import { describe, expect, test } from 'vitest'
import { house, houseScene, STEPS } from '../e2e/fixtures/house'
import { sampleVilla } from '../src/samples/villa'
import { createShaper } from '../src/shapes'
import type { Spot3 } from '../src/view/frame'
import { findPath } from '../src/view/path'
import { createSolid } from '../src/view/solids'
import { createVisit, whereIs } from '../src/view/visit'
import { createFloor } from '../src/view/walk'

const solids = [...house().values()].map(createSolid)
const floor = createFloor(() => solids)

/** The space a visitor takes on each side. */
const RADIUS = 0.2

/** Walks in steps of a slow tablet: 20 pictures a second at 2 m/s. */
function walk(from: Spot3, angle: number, seconds: number): Spot3 {
  let at = from
  for (let i = 0; i < seconds * 20; i++) at = floor.walk(at, Math.cos(angle) * 0.1, Math.sin(angle) * 0.1)
  return at
}

describe('walls', () => {
  // The inside face of the west wall is at x = 0.2, so the visitor stops at 0.4.
  test('stop the visitor', () => {
    expect(walk([2, 1.5, 0], Math.PI, 5)[0]).toBeCloseTo(0.2 + RADIUS, 2)
  })

  test.each([0.05, 0.5, 20])('are never crossed, whatever the direction, in pictures %d m apart', (stride) => {
    for (let i = 0; i < 30; i++) {
      const angle = (i * 12 * Math.PI) / 180
      let at: Spot3 = [2, 1.5, 0]
      for (let gone = 0; gone < 20; gone += stride) at = floor.walk(at, Math.cos(angle) * stride, Math.sin(angle) * stride)
      // Inside the house, whichever room or storey this direction leads to.
      expect(at[0]).toBeGreaterThan(0.2 + RADIUS - 0.01)
      expect(at[0]).toBeLessThan(9.8 - RADIUS + 0.01)
      expect(at[1]).toBeGreaterThan(0.2 + RADIUS - 0.01)
      expect(at[1]).toBeLessThan(4.8 - RADIUS + 0.01)
    }
  }, 20_000)

  test('are followed when met at an angle', () => {
    const at = walk([2, 1, 0], (200 * Math.PI) / 180, 6)
    expect(at[0]).toBeLessThan(0.45)
    expect(at[1]).toBeLessThan(0.45)
  })

  test('and corners always let the visitor go again', () => {
    const corner = walk([1, 1, 0], (225 * Math.PI) / 180, 4)
    expect(Math.hypot(corner[0] - 0.4, corner[1] - 0.4)).toBeLessThan(0.05)
    expect(Math.hypot(...walk(corner, (45 * Math.PI) / 180, 1).map((v, i) => v - corner[i]!))).toBeGreaterThan(1.5)
    expect(walk(corner, 0, 1)[0]).toBeGreaterThan(2)
  })
})

test('a closed door lets the visitor through', () => {
  // From the living room to the workshop, through the leaf at x = 4.05.
  expect(walk([3, 2.45, 0], 0, 1.5)[0]).toBeGreaterThan(5)
})

describe('stairs', () => {
  const foot: Spot3 = [4.7, 4.3, 0]

  // 16 steps of 0.25 m from x = 5: the top step ends at x = 9, at 3 m.
  test('are climbed and descended', () => {
    const top = walk(foot, 0, 2.4)
    expect(top[2]).toBeCloseTo(3, 5)
    expect(top[0]).toBeGreaterThan(9)
    const back = walk(top, Math.PI, 2.6)
    expect(back[2]).toBeCloseTo(0, 5)
    expect(back[0]).toBeLessThan(5)
  })

  test('are felt as a slope', () => {
    const visit = createVisit(floor, () => undefined)
    visit.start(foot, 0)
    visit.step(0)
    visit.walk(1, 0)
    const heights: number[] = []
    for (let now = 16; now < 2600; now += 16) {
      visit.step(now)
      heights.push(visit.view().target[2])
    }
    const jumps = heights.map((height, i) => (i === 0 ? 0 : height - heights[i - 1]!))
    // At 2.1 m/s a slope of 3 / 4 rises 0.025 m in a picture. A step would rise 0.1875 m at once.
    expect(Math.max(...jumps)).toBeLessThan(0.045)
    expect(heights.at(-1)! - heights[0]!).toBeCloseTo(3, 1)
  })
})

describe('edges', () => {
  // The glass railing is 0.03 m thick, from y = 0: the visitor stops at 0.03 + 0.20.
  test('a railing stops the visitor', () => {
    expect(walk([2, 2, 3], -Math.PI / 2, 4)[1]).toBeCloseTo(0.23, 2)
  })

  test('the visitor does not fall into the stair hole', () => {
    for (const x of [5.5, 6.5, 7.5, 8]) expect(walk([x, 2.5, 3], Math.PI / 2, 3)[2]).toBeGreaterThan(2.9)
  })

  test('nor off the terrace', () => {
    const at = walk([8, 2, 3], 0, 5)
    expect(at[2]).toBeCloseTo(3, 5)
    expect(at[0]).toBeGreaterThan(9.5)
    expect(at[0]).toBeLessThan(10)
  })
})

describe('outdoors', () => {
  // The south face of the house is at y = 0, and one can go 40 m away from it.
  const FURTHEST = -40

  test('the visitor can stand back, and is never lost', () => {
    const at = walk([5, -2, 0], -Math.PI / 2, 30)
    // 30 s at 2 m/s would lead 60 m away.
    expect(at[1]).toBeCloseTo(FURTHEST, 0)
    expect(walk(at, Math.PI / 2, 5)[1]).toBeCloseTo(FURTHEST + 10, 0)
  })

  test('a place touched further away leads as far as one can go', () => {
    const visit = createVisit(floor, () => undefined)
    visit.start([5, -20, 0], -90)
    visit.goTo([5, -90, 0])
    for (let now = 0; visit.walking && now < 20_000; now += 50) visit.step(now)
    expect(visit.walking).toBe(false)
    expect(visit.at[1]).toBeCloseTo(FURTHEST, 0)
  })
})

describe('walking to a place', () => {
  const follow = (way: Spot3[]) => {
    let at = way[0]!
    for (const next of way.slice(1)) {
      for (let i = 0; i < 400 && Math.hypot(next[0] - at[0], next[1] - at[1]) > 0.03; i++) {
        const gap = Math.hypot(next[0] - at[0], next[1] - at[1])
        at = floor.walk(at, ((next[0] - at[0]) / gap) * Math.min(gap, 0.1), ((next[1] - at[1]) / gap) * Math.min(gap, 0.1))
      }
    }
    return at
  }

  test('goes through the door, not through the wall', () => {
    const way = findPath(floor, [3.5, 0.6, 0], [5, 0.6, 0])
    // The door is between y = 2.0 and 2.9.
    const through = way.findIndex((spot) => spot[0] > 4.05)
    const [a, b] = [way[through - 1]!, way[through]!]
    const y = a[1] + ((4.05 - a[0]) / (b[0] - a[0])) * (b[1] - a[1])
    expect(y).toBeGreaterThan(2)
    expect(y).toBeLessThan(2.9)
    const end = follow(way)
    expect(Math.hypot(end[0] - 5, end[1] - 0.6)).toBeLessThan(0.05)
  })

  test('climbs to another storey', () => {
    const end = follow(findPath(floor, [2, 1.5, 0], [6, 2, 3]))
    expect(end[2]).toBeCloseTo(3, 5)
    expect(Math.hypot(end[0] - 6, end[1] - 2)).toBeLessThan(0.05)
  })

  test('comes as near as possible to a place that cannot be reached', () => {
    // On top of the parapet side, outside the railing: the way stops inside.
    const way = findPath(floor, [2, 2, 3], [2, -0.5, 3])
    expect(way.at(-1)![1]).toBeGreaterThan(0)
  })
})

// The stairs of the villa turn around a narrow post: 18 risers of 3.20 / 18 = 0.178 m, then 18 of 3.10 / 18 = 0.172 m.
describe('from the entrance of the villa to its terrace, 6.30 m higher, and back', async () => {
  const shapes = (await createShaper()).update(sampleVilla())
  const villa = [...shapes.values()].flatMap((shape) => (shape ? [createSolid(shape)] : []))
  const entrance: Spot3 = [4.2, 1, 0]
  const terrace: Spot3 = [6, 1.8, 6.3]

  test.each([16, 125])('with a picture every %i ms', (frame) => {
    const visit = createVisit(createFloor(() => villa), () => undefined)
    visit.start(entrance, 90)
    let now = 0
    for (const goal of [terrace, entrance]) {
      visit.goTo(goal)
      // Half a minute is enough: about 25 m each way at 2.1 m/s, slower in the turns.
      for (const end = now + 30_000; visit.walking && now < end; now += frame) visit.step(now)
      expect(Math.hypot(...visit.at.map((value, i) => value - goal[i]!))).toBeLessThan(0.1)
    }
  }, 20_000)
})

describe('where the visitor is', () => {
  test('follows the boundaries of the rooms', () => {
    expect(whereIs(houseScene, [2, 1, 0])).toEqual({ storey: 'ground', room: 'salon' })
    expect(whereIs(houseScene, [7, 1, 0])).toEqual({ storey: 'ground', room: 'atelier' })
    expect(whereIs(houseScene, [7, 1, 3])).toEqual({ storey: 'first', room: 'terrace' })
    expect(whereIs(houseScene, [7, -3, 0])).toEqual({ storey: 'ground', room: null })
  })

  test('starts beside a wall when the place asked for is inside it', () => {
    const at = floor.nearestPlace([4.05, 1, 0])!
    expect(Math.abs(at[0] - 4.05)).toBeGreaterThan(RADIUS)
    expect(at[2]).toBe(0)
  })
})

test('the stair of the test house fits between its storeys', () => {
  expect(STEPS.count * STEPS.rise).toBe(3)
})
