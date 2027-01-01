import { describe, expect, test } from 'vitest'
import { followed, held, lined, measured, onScreen, scaledBy, toPicture, toProject } from '../src/sheets/place'
import type { Placed } from '../src/sheets/types'

/** A sheet of 2000 × 1000 pixels on which a metre has 100 pixels. */
const SIZE = { width: 2000, height: 1000 }
const PLACED: Placed = { at: [0, 0], rotation: 0, metresPerPixel: 0.01 }

const near = (found: readonly number[] | undefined, expected: readonly number[]) => {
  expect(found).toHaveLength(expected.length)
  expected.forEach((value, i) => expect(found![i]).toBeCloseTo(value, 6))
}

describe('where a sheet lies in the building', () => {
  test('its bottom left corner is at the given place, and y goes up', () => {
    near(toProject({ ...PLACED, at: [3, 4] }, SIZE, [0, 1000]), [3, 4])
    // 200 pixels to the right are 2 m, 300 pixels up are 3 m.
    near(toProject({ ...PLACED, at: [3, 4] }, SIZE, [200, 700]), [5, 7])
  })

  test('it turns anticlockwise around that corner', () => {
    near(toProject({ ...PLACED, at: [3, 4], rotation: 90 }, SIZE, [200, 1000]), [3, 6])
  })

  test('the way back is exact', () => {
    const placed = { at: [-2.5, 7.1], rotation: 33, metresPerPixel: 0.0042 } as const
    near(toPicture(placed, SIZE, toProject(placed, SIZE, [812, 431])), [812, 431])
  })

  test('under a plan, each pixel is where the plan shows its place', () => {
    const placed = { at: [1, 2], rotation: 20, metresPerPixel: 0.01 } as const
    const view = { x: 400, y: 300, scale: 50 }
    const [a, b, c, d, e, f] = onScreen(placed, SIZE, view)
    const [x, y] = toProject(placed, SIZE, [700, 250])
    // The plan puts a point at x0 + 50·x and y0 − 50·y.
    near([a * 700 + c * 250 + e, b * 700 + d * 250 + f], [400 + 50 * x, 300 - 50 * y])
  })
})

describe('the scale of a sheet', () => {
  const ends = [[100, 500], [600, 500]] as const

  test('5 m written over 500 pixels: a centimetre for a pixel', () => {
    expect(scaledBy(undefined, SIZE, ends, 5)).toEqual({ at: [0, 0], rotation: 0, metresPerPixel: 0.01 })
  })

  test('another dimension is measured, and its difference shows', () => {
    const { metresPerPixel } = scaledBy(undefined, SIZE, ends, 5)
    // 300 and 400 pixels at right angles: 500 pixels along the slope.
    expect(measured(metresPerPixel, [[200, 200], [500, 600]])).toBeCloseTo(5, 9)
  })

  test('another scale keeps the middle of the dimension where it was', () => {
    const before = { at: [10, 20], rotation: 30, metresPerPixel: 0.01 } as const
    const after = scaledBy(before, SIZE, ends, 5.5)
    expect(after.metresPerPixel).toBeCloseTo(0.011, 9)
    expect(after.rotation).toBe(30)
    near(toProject(after, SIZE, [350, 500]), toProject(before, SIZE, [350, 500]))
  })
})

describe('lining a storey up with another', () => {
  test('one place moves the sheet, and nothing turns', () => {
    const line = lined(SIZE, [{ spot: [500, 500], point: [12, 8] }], 0, 0.01)!
    // The place is 5 m from the left and 5 m from the bottom of the sheet.
    near(line.placed.at, [7, 3])
    expect(line).toMatchObject({ gap: 0, placed: { rotation: 0, metresPerPixel: 0.01 } })
  })

  test('without a scale, one place is not enough', () => {
    expect(lined(SIZE, [{ spot: [500, 500], point: [12, 8] }], 0, null)).toBeNull()
  })

  test('two places turn it, and a known scale is kept: the difference is shared', () => {
    // 1000 pixels are 10 m on the sheet, but 10.04 m in the building, where the line goes up.
    const line = lined(SIZE, [{ spot: [500, 500], point: [2, 1] }, { spot: [1500, 500], point: [2, 11.04] }], 0, 0.01)!
    expect(line.gap).toBeCloseTo(0.04, 9)
    expect(line.placed.rotation).toBeCloseTo(90, 9)
    expect(line.placed.metresPerPixel).toBe(0.01)
    near(toProject(line.placed, SIZE, [500, 500]), [2, 1.02])
    near(toProject(line.placed, SIZE, [1500, 500]), [2, 11.02])
  })

  test('without a scale, two places give it', () => {
    const line = lined(SIZE, [{ spot: [0, 1000], point: [0, 0] }, { spot: [2000, 1000], point: [25, 0] }], 0, null)!
    expect(line.gap).toBeCloseTo(0, 9)
    near([...line.placed.at, line.placed.rotation, line.placed.metresPerPixel], [0, 0, 0, 0.0125])
  })

  test('the same place twice says nothing', () => {
    expect(lined(SIZE, [{ spot: [5, 5], point: [0, 0] }, { spot: [5, 5], point: [1, 0] }], 0, 0.01)).toBeNull()
  })

  test('a turned sheet is never turned by more than half a turn', () => {
    const line = lined(SIZE, [{ spot: [100, 500], point: [0, 0] }, { spot: [200, 510], point: [-1, 0.05] }], 0, 0.01)!
    expect(Math.abs(line.placed.rotation)).toBeLessThanOrEqual(180)
  })

  test('held by one place, it turns around it', () => {
    const turned = held(SIZE, [500, 500], [12, 8], 45, 0.01)
    near(toProject(turned, SIZE, [500, 500]), [12, 8])
  })
})

test('after a quarter turn of the picture, every place stays in the building', () => {
  const placed = { at: [4, -3], rotation: 12, metresPerPixel: 0.01 } as const
  const after = { width: 1000, height: 2000 }
  // Turned to the right: what was at (x, y) is now at (1000 − y, x).
  const turn = ([x, y]: readonly [number, number]) => [1000 - y, x] as const
  const corners = [[0, 0], [2000, 0], [2000, 1000], [0, 1000]] as const
  const next = followed(placed, SIZE, after, corners.map((spot) => [spot, turn(spot)]))
  near(toProject(next, after, turn([730, 220])), toProject(placed, SIZE, [730, 220]))
  expect(next.metresPerPixel).toBeCloseTo(0.01, 9)
  expect(next.rotation).toBeCloseTo(12 + 90, 6)
})
