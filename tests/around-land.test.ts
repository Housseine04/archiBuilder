import { Vector3 } from 'three'
import { describe, expect, test } from 'vitest'
import { footprintOf, orderOf } from '../src/around/building'
import { removeSurroundings } from '../src/around/commands'
import { makeModel } from '../src/around/model'
import { groundHit, landOf as landAround } from '../src/around/model/land'
import { groundUnder } from '../src/around/model/under'
import { reliefFor } from '../src/around/relief'
import type { Extract, Mesh, ModelOrder } from '../src/around/types'
import { createLandscaper, heightOfLand } from '../src/ground'
import { differences } from '../src/core/outputs'
import { area } from '../src/plan'
import type { Command, Project } from '../src/project'
import type { Spot3 } from '../src/view/frame'
import { createFloor } from '../src/view/walk'
import { around, box, given, neighbour, town, unknown } from './around-town'
import { add, after } from './core-sample'
import { halfLevels, hipped } from './croquis-homes'

const choose = (field: string, to: unknown): Command => ({ do: 'settings', field: [field], to }) as Command
const levelled = (height: number) => ({ id: 'p', kind: 'flat', outline: { points: box(-14, -10, 40, 30) }, height: { above: 'zero', value: given(height) } })
/** A plot of 40 by 30 m, flat at +1,00, whose south side is the street. The house of the orchard stands on it. */
const plot = (own: object = {}) => ({
  outline: { points: box(-14, -10, 40, 30) }, digs: [],
  marks: [levelled(1)], ...own,
})
/** North is up the sheet, level 0,00 is at 30 m, and the maps rise by 1 m every 20 m to the north. */
const placed = (...more: Command[]): Project => hipped(choose('north', given(90)), choose('around', around()), choose('ground', plot()), ...more)
const landOf = async (project: Project, relief = reliefFor(town(), project)) => (await createLandscaper())(project, undefined, relief) ?? null

/** Every height at which a vertical line meets a mesh. */
function heightsAt({ positions, triangles }: Mesh, x: number, y: number): number[] {
  const found: number[] = []
  for (let i = 0; i < triangles.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((n) => [0, 1, 2].map((k) => positions[triangles[i + n]! * 3 + k]!)) as [number[], number[], number[]]
    const size = (b[0]! - a[0]!) * (c[1]! - a[1]!) - (b[1]! - a[1]!) * (c[0]! - a[0]!)
    if (Math.abs(size) < 1e-6) continue
    const v = ((x - a[0]!) * (c[1]! - a[1]!) - (y - a[1]!) * (c[0]! - a[0]!)) / size
    const w = ((b[0]! - a[0]!) * (y - a[1]!) - (b[1]! - a[1]!) * (x - a[0]!)) / size
    if (v >= 0 && w >= 0 && v + w <= 1) found.push(a[2]! + v * (b[2]! - a[2]!) + w * (c[2]! - a[2]!))
  }
  return found
}

describe('the relief of the maps in the project', () => {
  test('has the axes of the project, and its heights above the sea', () => {
    // North is along +x, and the origin lies 60 m north of the middle of the maps, at 33 m. One metre along x is one metre further north.
    const project = placed(choose('north', given(0)), choose('around', around({ at: [0, 60] })))
    const { points, step } = reliefFor(town(), project)!
    expect(step).toBe(5)
    for (const [x, , altitude] of points) expect(altitude).toBeCloseTo(33 + x / 20, 6)
    // Around the plot of 40 by 30 m and no further: a crossing every 5 m, with one more row on each side.
    expect(points.length).toBeGreaterThanOrEqual(9 * 7)
    expect(points.length).toBeLessThan(12 * 10)
  })

  test('is the same one until the place changes', () => {
    const [extract, project] = [town(), placed()]
    const first = reliefFor(extract, project)
    expect(reliefFor(extract, after(project, [choose('areaRule', 'structure-faces')]))).toBe(first)
    expect(reliefFor(extract, after(project, [choose('around', around({ at: [1, 0] }))]))).not.toBe(first)
  })

  test('waits for the north, and for its own maps', () => {
    expect(reliefFor(town(), placed(choose('north', unknown)))).toBeUndefined()
    expect(reliefFor(town({ id: 'other' }), placed())).toBeUndefined()
  })

  test('makes the land where the architect gave no height', async () => {
    const land = (await landOf(placed(choose('ground', plot({ marks: [] })))))!
    // 30 m + 15 / 20 above the sea, and level 0,00 is at 30 m.
    expect(heightOfLand(land, [20, 15])).toBeCloseTo(0.75, 2)
    expect(heightOfLand(land, [-10, -8])).toBeCloseTo(-0.4, 2)
    expect(land.notes).toEqual(["Sol montré d'après la carte : ses hauteurs ne sont pas données."])
    // Level 0,00 is 29 m above the sea: the same land is a metre higher.
    const lay = await createLandscaper()
    const project = placed(choose('ground', plot({ marks: [] })))
    lay(project, undefined, reliefFor(town(), project))
    const lower = after(project, [choose('around', around({ zero: given(29) }))])
    expect(heightOfLand(lay(lower, differences(project, lower), reliefFor(town(), lower))!, [20, 15])).toBeCloseTo(1.75, 2)
  })
})

describe('what the architect gave', () => {
  const heights = async (project: Project) => {
    const land = (await landOf(project))!
    return [[20, 15], [-10, -8], [5, 17]].map((at) => heightOfLand(land, at as [number, number]))
  }

  test('a height for all of the land counts in place of the maps', async () => {
    expect(await heights(placed(choose('ground', plot({ marks: [] })), choose('groundLevel', given(-0.2))))).toEqual([-0.2, -0.2, -0.2])
  })

  test('one mark is enough to do without the maps: the drawings know nothing of them', async () => {
    const terrace = { ...levelled(1), outline: { points: box(-4, -4, 20, 16) } }
    expect(await heights(placed(choose('ground', plot({ marks: [terrace] }))))).toEqual([1, 1, 1].map((height) => expect.closeTo(height, 6)))
  })
})

describe('one ground around the building', () => {
  test('the land of the architect counts on her plot, the maps outside', async () => {
    const project = placed()
    const land = await landOf(project)
    const extract = town({ trees: [{ id: 'mine', at: [20, 10], height: 8 }, { id: 'theirs', at: [20, 40], height: 8 }] })
    const model = makeModel(extract, orderOf(project, land)!)!
    expect(heightsAt(model.relief, 20, 10)).toEqual([])
    expect(groundUnder(model, 20, 10)).toBeCloseTo(1, 6)
    // 42 m to the north, the maps give 42 / 20 = 2.10 m.
    expect(heightsAt(model.relief, 21, 42)).toEqual([expect.closeTo(2.1, 2)])
    expect(groundUnder(model, 21, 42)).toBeCloseTo(2.1, 2)
    // Each tree stands on its own ground: 1 + 8, and 2 + 8.
    const tops = [0, 1].map((i) => model.crowns.balls[i * 4 + 2]! + model.crowns.balls[i * 4 + 3]!)
    expect(tops).toEqual([expect.closeTo(9, 2), expect.closeTo(10, 2)])
  })

  test('the maps go down to a land that is lower than they are', async () => {
    // At the north side of the plot, at y = 20, the maps are at +1,00. The plot is at 0,20.
    const project = placed(choose('ground', plot({ marks: [levelled(0.2)] })))
    const { positions, normals } = makeModel(town(), orderOf(project, await landOf(project))!)!.relief
    const side = [...Array(positions.length / 3).keys()].filter((i) => Math.abs(positions[i * 3 + 1]! - 19.98) < 1e-3 && positions[i * 3]! > -13 && positions[i * 3]! < 25)
    const heights = side.map((i) => positions[i * 3 + 2]!)
    expect(Math.max(...heights)).toBeCloseTo(1, 2)
    expect(Math.min(...heights)).toBeLessThan(0.2)
    // It is seen from the plot, which lies to the south of it.
    for (const i of side) expect(normals[i * 4 + 1]).toBe(-32767)
  })

  test('without a land of her own, the building is taken out of the maps as before', async () => {
    const project = placed(choose('ground', undefined))
    const order = orderOf(project, await landOf(project))!
    expect(order).not.toHaveProperty('land')
    const model = makeModel(town(), order)!
    expect(heightsAt(model.relief, 5, 4)).toEqual([])
    expect(heightsAt(model.relief, 21, 12)).toEqual([expect.closeTo(0.6, 2)])
  })

  test('the ground between the house and the next crossings of the maps keeps its height', () => {
    // A hill of one crossing, 2 m high, 5 m from the house: it stands right beside the cut.
    const extract = town()
    const { reach, step, across } = extract.relief
    extract.relief.heights[((10 + reach) / step) * across + (-5 + reach) / step]! += 2
    const model = makeModel(extract, { around: around(), north: 90, footprint: [{ outer: box(0, 0, 10, 8), holes: [] }], hasBasement: false })!
    expect(heightsAt(model.relief, -5.001, 9.999)[0]).toBeCloseTo(0.5 + 2, 1)
  })
})

describe('the height of level 0,00', () => {
  const zeroIn = (project: Project) => orderOf(project, null)!.around.zero

  test('has one answer, wherever it was given', () => {
    const waiting = choose('around', around({ zero: unknown }))
    expect(zeroIn(placed(waiting, choose('ground', plot({ zero: given(31.4) }))))).toEqual(given(31.4))
    expect(zeroIn(placed(choose('ground', plot({ zero: given(31.4) }))))).toEqual(given(30))
    expect(orderOf(placed(choose('north', unknown)), null)).toBeNull()
  })

  test('stays with the land when the surroundings go', () => {
    const project = placed()
    const left = after(project, removeSurroundings(project.settings))
    expect(left.settings).not.toHaveProperty('around')
    expect(left.settings.ground!.zero).toEqual(given(30))
    expect(after(hipped(choose('around', around()), choose('ground', undefined)), removeSurroundings()).settings).not.toHaveProperty('ground')
  })
})

describe('what the building covers', () => {
  const covered = (project: Project) => footprintOf(project).reduce((sum, one) => sum + area(one), 0)

  test('both halves of a split level', () => {
    // From −0.30 to 12.30, and from −0.30 to 8.30.
    expect(covered(halfLevels())).toBeCloseTo(12.6 * 8.6, 1)
  })

  test('a wall that comes up from the cellar', () => {
    const wing = { id: 'wing', type: 'wall', storey: 'cellar', path: { points: [[14, 0], [18, 0]] }, assembly: 'wall', line: 'left', external: true, base: { level: 'low', offset: given(0) }, top: { level: 'high', offset: given(0) } }
    // Four metres of a wall of 0.30 m beside the house.
    expect(covered(hipped(add('elements', wing))) - covered(hipped())).toBeCloseTo(4 * 0.3, 2)
  })
})

test('the land of the architect is the ground up to the walls, without the easing of the maps', async () => {
  const project = placed()
  const met = landAround(makeModel(town(), orderOf(project, await landOf(project))!)!)
  // The house goes to −0,30 in plan, and her land is flat at +1,00.
  expect(met.ground(-0.5, 4)).toBeCloseTo(1, 6)
  expect(met.isBuilt(5, 4)).toBe(true)
  expect(met.isBuilt(-0.5, 4)).toBe(false)
})

/** A house of 10 × 12 m, on a ground that is level with its floor in front (y = 0) and 0,60 m higher behind (y = 12). */
const HOUSE = [{ outer: box(-5, 0, 10, 12), holes: [] }]
const outside = (extract: Extract = town(), own: Partial<ModelOrder> = {}) => landAround(makeModel(extract, { around: around(), north: 90, footprint: HOUSE, hasBasement: false, ...own })!)

/** Walks in steps of a slow tablet: 20 pictures a second at 2 m/s. */
function walk(around: ReturnType<typeof outside>, from: Spot3, towards: [number, number], metres: number): Spot3 {
  const floor = createFloor(() => [], undefined, around)
  let at = from
  for (let gone = 0; gone < metres - 0.01; gone += 0.1) at = floor.walk(at, towards[0] * 0.1, towards[1] * 0.1)
  return at
}

describe('the ground that a visitor walks on', () => {
  test('follows the hill, and comes to the floor of the building at its walls', () => {
    const { ground } = outside()
    // 1 m every 20 m: 2 m up, 40 m behind the origin.
    expect(ground(30, 40)).toBeCloseTo(2, 2)
    // The ground of the viewer is 3 cm under the floor, so that the two never flicker.
    expect(ground(0, 6)).toBe(-0.03)
    // Against the back wall the hill is 0,60 m higher than the floor: a door there still opens on level ground.
    expect(ground(0, 12.001)).toBeCloseTo(-0.03, 2)
    expect(ground(0, 14.001)).toBeCloseTo(14 / 20, 2)
    // Halfway over the two metres between them, half of the way from −0,03 to 0,65 m.
    expect(ground(0, 13)).toBeCloseTo((0.65 - 0.03) / 2, 2)
  })

  test('carries the visitor up and down', () => {
    const [x, y, z] = walk(outside(), [20, 0, 0], [0, 1], 20)
    expect([x, y]).toEqual([expect.closeTo(20, 2), expect.closeTo(20, 1)])
    expect(z).toBeCloseTo(1, 1)
  })
})

describe('neighbours stop the visitor', () => {
  // A house of 9 m from x = 20 to 30, whose west wall is in front of the visitor.
  const withOne = town({ neighbours: [neighbour('one', box(20, -5, 10, 10), { height: 9 })] })

  test('at their wall', () => {
    expect(walk(outside(withOne), [12, 0, 0], [1, 0], 12)[0]).toBeCloseTo(20 - 0.2, 1)
    expect(walk(outside(), [12, 0, 0], [1, 0], 12)[0]).toBeCloseTo(24, 1)
  })

  test('only once their height is known, and not when they are hidden', () => {
    const bare = town({ neighbours: [neighbour('one', box(20, -5, 10, 10))] })
    expect(walk(outside(bare), [12, 0, 0], [1, 0], 12)[0]).toBeCloseTo(24, 1)
    const hidden = around({ corrections: { one: { hidden: true } } })
    expect(walk(outside(withOne, { around: hidden }), [12, 0, 0], [1, 0], 12)[0]).toBeCloseTo(24, 1)
  })

  test('never inside the building, where the map may be a little wrong', () => {
    const over = town({ neighbours: [neighbour('shifted', box(4, 0, 10, 10), { height: 9 })] })
    expect(outside(over).obstacles(4.5, 5)).toEqual([])
    expect(outside(over).obstacles(6, 5)).toHaveLength(1)
  })
})

describe('what a finger touches', () => {
  const { ground } = outside()
  const hit = (from: Spot3, towards: Spot3) => groundHit(ground, from, new Vector3(...towards).normalize().toArray(), 500)

  test('is the hill, not the level below it', () => {
    // From 22 m above level 0,00 at y = 40, straight down: the ground there is 2 m up.
    expect(hit([30, 40, 22], [0, 0, -1])).toBeCloseTo(20, 1)
    // Level, 5 m up, towards the hill: it meets the ground where that is 5 m up, 100 m away.
    expect(hit([30, 0, 5], [0, 1, 0])).toBeCloseTo(100, 0)
  })

  test('is nothing when it points at the sky', () => {
    expect(hit([30, 40, 22], [0, -1, 1])).toBeNull()
  })
})

test('a corrected level 0,00 moves the ground, never the building', () => {
  // Level 0,00 at 29 m: the ground in the middle, at 30 m, is a metre above it.
  const raised = outside(town(), { around: around({ zero: given(29) }) })
  expect(raised.ground(30, 0)).toBeCloseTo(1, 2)
  expect(raised.ground(0, 6)).toBe(-0.03)
})
