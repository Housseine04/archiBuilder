import { Scene as World, Vector3 } from 'three'
import { describe, expect, test } from 'vitest'
import { outsideOf } from '../src/app/people/enliven'
import { sceneOf } from '../src/app/scene'
import { createLandscaper } from '../src/ground'
import { analyse, type Project } from '../src/project'
import { createShaper } from '../src/shapes'
import { createBuilding } from '../src/view/building'
import { eyeOf, fit, RAD, shows, STEEPEST, type Spot3 } from '../src/view/frame'
import { createGround, cutOfLand } from '../src/view/ground'
import type { Looks } from '../src/view/looks'
import type { Shared } from '../src/view/materials'
import { createOrbit } from '../src/view/orbit'
import { firstHit } from '../src/view/solids'
import { createVisit, whereIs } from '../src/view/visit'
import { createFloor } from '../src/view/walk'
import { at, box, build, levels, slab, walls } from './ground-building'
import { ground, halvesIn, landOf, yard } from './land-house'

const [shaper, landscape] = [await createShaper(), await createLandscaper()]

/** The building and its land as the 3D view holds them, without a screen. */
function show(project: Project) {
  const shared = { uPixel: { value: null } } as unknown as Shared
  const building = createBuilding(shared, { take: () => 0, release: () => undefined } as unknown as Looks)
  const scene = sceneOf(project, analyse(project).rooms)
  building.setScene(scene)
  building.setShapes(shaper.update(project))
  const land = createGround(shared, building.world, new World(), { value: null } as never)
  land.setLand(landscape(project) ?? null)
  building.setFoot(land.land!.foot)
  return { scene, building, land, floor: createFloor(() => building.solids.values(), () => land.solids) }
}

const { scene, building, land, floor } = show(halvesIn())

/** Walks on his own to each place in turn, and gives where he stands after each of them. */
function visitor(from: Spot3, goals: Spot3[]): Spot3[] {
  const visit = createVisit(floor, () => undefined)
  visit.start(from, 90)
  let now = 0
  return goals.map((goal) => {
    visit.goTo(goal)
    for (const end = now + 40_000; visit.walking && now < end; now += 40) visit.step(now)
    return visit.at
  })
}
const place = (spot: Spot3) => spot.map((value) => Math.round(value * 10) / 10 + 0)

const [street, living, cave, garden, bedroom, under, study]: Spot3[] = [
  [6.5, -6, -0.3], [3, 3, 0], [6, 4, -3], [4, 10, -3], [12, 3, 1.4], [3, 6.5, 0], [3, 6.5, 2.6],
] as Spot3[]

describe('a visitor', () => {
  test('comes in from the street over a step of 0,30 m, goes down to the cellar and out into the yard, and up to the half storey and the mezzanine', () => {
    const goals = [living, cave, garden, living, bedroom, under, study, street] as Spot3[]
    expect(visitor(street!, goals).map(place)).toEqual(goals.map(place))
  }, 50_000)

  test('meets the step in front of the door', () => {
    // The outside face of the wall is at y = 0.
    expect(floor.walk([6.5, -0.3, -0.3], 0, 0.2)[2]).toBeCloseTo(-0.3, 5)
    expect(floor.walk([6.5, -0.1, -0.3], 0, 0.2)[2]).toBeCloseTo(0, 5)
  })

  test('does not get into a door that is 0,50 m above the land', () => {
    const { floor: higher } = show(halvesIn(ground(-0.5)))
    let at: Spot3 = [6.5, -3, -0.5]
    for (let i = 0; i < 60; i++) at = higher.walk(at, 0, 0.1)
    expect(at[1]).toBeLessThan(0)
    expect(at[2]).toBeCloseTo(-0.5, 5)
  }, 20_000)

  test('walks from the ground of the maps on to the plot, where the land of the architect is the ground', () => {
    const plot = createGround({ uPixel: { value: null } } as unknown as Shared, new World(), new World(), { value: null } as never)
    plot.setLand(land.land, false)
    expect(plot.solids.length).toBe(land.solids.length - 1)
    const around = createFloor(() => building.solids.values(), () => plot.solids, { ground: (x, y) => (plot.isOn(x, y) ? null : -0.5) })
    expect(around.walk([4, -17, -0.5], 0, 0.5)[2]).toBeCloseTo(-0.5, 5)
    expect(around.walk([4, -17, -0.5], 0, 3)).toEqual([expect.closeTo(4, 2), expect.closeTo(-14, 2), expect.closeTo(-0.3, 5)])
    expect(around.floorAt(4, 10, -3)).toBeCloseTo(-3, 5)
  })

  test('does not fall into the yard', () => {
    let at: Spot3 = [4.5, 16, -0.3]
    for (let i = 0; i < 80; i++) at = floor.walk(at, 0, -0.1)
    // The outside face of the retaining wall is at y = 11,20.
    expect(at[1]).toBeGreaterThan(11)
    expect(at[2]).toBeCloseTo(-0.3, 5)
  })

  test('comes up to the wall of a cellar whose floor ends 4 cm before it', () => {
    const near = show(build([
      ...levels, ...walls('c', 'cellar', box(0, 0, 10, 8), at('below', -0.2), at('top')),
      slab('cf', 'cellar', box(0.34, 0.34, 9.66, 7.66), at('below')), slab('gf', 'ground', box(0.3, 0.3, 9.7, 7.7), at('zero')),
    ]))
    let spot: Spot3 = [5, 4, -3]
    for (let i = 0; i < 80; i++) spot = near.floor.walk(spot, -0.1, 0)
    // The inside face is at x = 0,30, and the visitor takes 0,20 m on each side.
    expect(spot[0]).toBeCloseTo(0.5, 2)
  })

  test('is told the storey and the room where he stands', () => {
    const where = (spot: Spot3) => Object.values(whereIs(scene, spot))
    expect(where(cave!)).toEqual(['cellar', 'cave'])
    expect(where(living!)).toEqual(['ground', 'living'])
    // Half a storey above the living room: the next floor of the same storey.
    expect(where(bedroom!)).toEqual(['east', 'bedroom'])
    expect(where(under!)).toEqual(['ground', 'living'])
    expect(where(study!)).toEqual(['mezzanine', 'study'])
    expect(where(street!)).toEqual(['ground', null])
  })
})

describe('the camera', () => {
  const orbit = (heights: (x: number, y: number) => number) => createOrbit({
    size: () => ({ width: 1000, height: 700 }), centre: building.centre, reach: building.reach, whole: building.reach, isWide: () => false, land: heights,
    lowest: () => -3.2, under: () => null, open: (_from, _direction, far) => far, calm: () => true,
  }, () => undefined)

  test('never goes under the land, also where it rises', () => {
    // One metre up for ten metres to the north.
    const heights = (_x: number, y: number) => y * 0.1
    const camera = orbit(heights)
    for (const yaw of [0, 90, 180, 270]) for (const distance of [5, 20, 60]) {
      camera.go({ target: [7, 4, -3], yaw: yaw * RAD, pitch: -40 * RAD, distance, field: 30 }, true)
      // A long pull upwards turns the camera down towards the land.
      camera.beginTurn()
      for (let i = 0; i < 40; i++) camera.turn([0, -50])
      const [x, y, z] = eyeOf(camera.view)
      // It keeps 0,45 m over it.
      expect(z).toBeGreaterThan(heights(x, y) + 0.44)
    }
  })
})

describe('the land on the screen', () => {
  const everywhere = { storey: null, cut: null }

  test('hides the cellar until something opens it', () => {
    // Straight down beside the house, where there is nothing but earth over the foot of the cellar.
    land.arrange(everywhere, scene.storeys, building.centre())
    const down = new Vector3(0, 0, -1)
    const first = (x: number, y: number) => {
      const from = new Vector3(x, y, 20)
      const hit = firstHit(land.solids, from, down, { sight: () => land.sight(from, down) })
      return hit && Math.round(hit.point.z * 100) / 100
    }
    expect(first(-5, 4)).toBe(-0.3)
    expect(first(4, 9)).toBe(-3)
    // A cut across the middle of the building, at x = 7 m, takes away what lies to the east.
    land.arrange({ storey: null, cut: { kind: 'vertical', angle: 0, offset: 0 } }, scene.storeys, building.centre())
    expect(first(6.9, -5)).toBe(-0.3)
    expect(first(7.1, -5)).toBeNull()
    land.arrange(everywhere, scene.storeys, building.centre())
  })

  test('is taken away down to the floor of a cellar that is looked at alone, and not for the storeys above it', () => {
    const cut = (storey: string) => cutOfLand({ storey, cut: null }, scene.storeys, land.land!.foot, building.centre())
    // 3 cm below the floor at −3,00.
    expect(cut('cellar')).toEqual({ plane: [0, 0, 1, -3.03], isDugAway: true })
    expect([cut('ground').plane, cut('east').plane]).toEqual([null, null])
  })
})

test('a building that is all in the earth is framed by its place on the land', () => {
  const { building: cellar } = show(build([
    ...levels, ...walls('c', 'cellar', box(0, 0, 10, 8), at('below', -0.2), at('zero', -0.2)), slab('cf', 'cellar', box(0, 0, 10, 8), at('below')),
    slab('ct', 'cellar', box(0, 0, 10, 8), at('zero'), 'roof'), ...landOf(undefined, 0.4),
  ]))
  expect(new Set(cellar.corners().map(([, , z]) => z))).toEqual(new Set([0.4]))
})

test('people are placed on the land as it is outside, and not in the yard that is dug', () => {
  const outside = outsideOf(land.land)
  // The land is 0,30 m under the ground floor. The yard is between x = 2 and 7, y = 8 and 11, with a wall of 0,20 m around it.
  expect([outside([6.5, -3]), outside([4, 9]), outside([7.1, 11.1]), outside([7.5, 12])]).toEqual([-0.3, null, null, -0.3])
  expect(outsideOf(null)([6.5, -3])).toBe(0)
})

test('what is dug beside the house has corners to frame, which the house alone would leave out of a view', () => {
  // A yard of 18 m by 14 m to the north of a house of 14 m by 8 m.
  const large = show(halvesIn(ground(-0.3, [{ ...yard, outline: box(2, 8, 20, 22) } as typeof yard])))
  const [house, dug] = [large.building.corners(), large.land.corners()]
  expect(dug).toHaveLength(8)
  // Down to its floor, and with its retaining walls of 0,20 m.
  expect([Math.min(...dug.map(([, , z]) => z)), Math.max(...dug.map(([, y]) => y))]).toEqual([-3, 22.2])
  for (const [yaw, pitch] of [[90 * RAD, -STEEPEST], [122 * RAD, -27 * RAD]] as const) {
    expect(shows(fit(house, yaw, pitch, 30, 4 / 3), dug, 4 / 3)).toBe(false)
    expect(shows(fit([...house, ...dug], yaw, pitch, 30, 4 / 3), dug, 4 / 3)).toBe(true)
  }
  expect(show(halvesIn(ground(-0.3, []))).land.corners()).toEqual([])
}, 30_000)

describe('storeys drawn apart', () => {
  const lifts = (apart: number) => {
    building.show({ furniture: true, people: false, storey: null, cut: null, apart }, 0, true)
    building.step(1)
    return ['cellar', 'ground', 'east', 'mezzanine'].map((id) => Math.round(building.liftOf(id, [0, 0, 0])! * 100) / 100)
  }

  test('keep the two halves of a split level together', () => {
    const [cellar, main, east, mezzanine] = lifts(2) as [number, number, number, number]
    expect(east).toBe(main)
    expect([main - cellar, mezzanine - main]).toEqual([2, 2])
  })

  test('bring the cellar out of the earth', () => {
    // Its foot, at −3,20, comes 2 m above the land at −0,30: 2,90 m and 2 m.
    expect(lifts(2)[0]).toBe(4.9)
    expect(lifts(0)).toEqual([0, 0, 0, 0])
  })
})
