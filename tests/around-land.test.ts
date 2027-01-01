import { Vector3 } from 'three'
import { describe, expect, test } from 'vitest'
import { makeModel } from '../src/around/model'
import { groundHit, landOf } from '../src/around/model/land'
import type { Extract, ModelOrder } from '../src/around/types'
import type { Spot3 } from '../src/view/frame'
import { createFloor } from '../src/view/walk'
import { around, box, given, neighbour, town } from './around-town'

/** A house of 10 × 12 m, on a ground that is level with its floor in front (y = 0) and 0,60 m higher behind (y = 12). */
const HOUSE = [{ outer: box(-5, 0, 10, 12), holes: [] }]
const land = (extract: Extract = town(), own: Partial<ModelOrder> = {}) => landOf(makeModel(extract, { around: around(), north: 90, footprint: HOUSE, hasBasement: false, ...own })!)

/** Walks in steps of a slow tablet: 20 pictures a second at 2 m/s. */
function walk(outside: ReturnType<typeof land>, from: Spot3, towards: [number, number], metres: number): Spot3 {
  const floor = createFloor(() => [], outside)
  let at = from
  for (let gone = 0; gone < metres - 0.01; gone += 0.1) at = floor.walk(at, towards[0] * 0.1, towards[1] * 0.1)
  return at
}

describe('the ground that a visitor walks on', () => {
  test('follows the hill, and comes to the floor of the building at its walls', () => {
    const { ground } = land()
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
    const [x, y, z] = walk(land(), [20, 0, 0], [0, 1], 20)
    expect([x, y]).toEqual([expect.closeTo(20, 2), expect.closeTo(20, 1)])
    expect(z).toBeCloseTo(1, 1)
  })
})

describe('neighbours stop the visitor', () => {
  // A house of 9 m from x = 20 to 30, whose west wall is in front of the visitor.
  const withOne = town({ neighbours: [neighbour('one', box(20, -5, 10, 10), { height: 9 })] })

  test('at their wall', () => {
    expect(walk(land(withOne), [12, 0, 0], [1, 0], 12)[0]).toBeCloseTo(20 - 0.2, 1)
    expect(walk(land(), [12, 0, 0], [1, 0], 12)[0]).toBeCloseTo(24, 1)
  })

  test('only once their height is known, and not when they are hidden', () => {
    const bare = town({ neighbours: [neighbour('one', box(20, -5, 10, 10))] })
    expect(walk(land(bare), [12, 0, 0], [1, 0], 12)[0]).toBeCloseTo(24, 1)
    const hidden = around({ corrections: { one: { hidden: true } } })
    expect(walk(land(withOne, { around: hidden }), [12, 0, 0], [1, 0], 12)[0]).toBeCloseTo(24, 1)
  })

  test('never inside the building, where the map may be a little wrong', () => {
    const over = town({ neighbours: [neighbour('shifted', box(4, 0, 10, 10), { height: 9 })] })
    expect(land(over).obstacles(4.5, 5)).toEqual([])
    expect(land(over).obstacles(6, 5)).toHaveLength(1)
  })
})

describe('what a finger touches', () => {
  const { ground } = land()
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
  const raised = land(town(), { around: around({ zero: given(29) }) })
  expect(raised.ground(30, 0)).toBeCloseTo(1, 2)
  expect(raised.ground(0, 6)).toBe(-0.03)
})
