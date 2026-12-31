import { describe, expect, test } from 'vitest'
import { area, flatten, pathLength, pointAt } from '../src/plan'

describe('a straight path', () => {
  // A 3-4-5 triangle side, then 2 m to the right.
  const path = { points: [[0, 0], [3, 4], [5, 4]] as const }

  test('its length is the sum of its segments', () => {
    expect(pathLength({ points: [...path.points] })).toBeCloseTo(5 + 2, 9)
  })

  test('a point is found along it, with the direction of travel', () => {
    const early = pointAt({ points: [...path.points] }, 2.5)
    expect(early.at[0]).toBeCloseTo(1.5, 9)
    expect(early.at[1]).toBeCloseTo(2, 9)
    expect(early.direction[0]).toBeCloseTo(3 / 5, 9)
    expect(early.direction[1]).toBeCloseTo(4 / 5, 9)

    const late = pointAt({ points: [...path.points] }, 6)
    expect(late.at[0]).toBeCloseTo(4, 9)
    expect(late.at[1]).toBeCloseTo(4, 9)
    expect(late.direction).toEqual([1, 0])
  })

  test('beyond its ends, the nearest end is returned', () => {
    expect(pointAt({ points: [...path.points] }, -1).at).toEqual([0, 0])
    expect(pointAt({ points: [...path.points] }, 99).at).toEqual([5, 4])
  })
})

describe('an arc', () => {
  // Half a circle of radius 2 around (2, 0): the tangent of a quarter of 180° is 1.
  // Travelling to the right, a positive bulge swells to the left, which is upwards.
  const half = { points: [[0, 0], [4, 0]] as [[number, number], [number, number]], bulges: { 0: 1 } }

  test('its length is exact', () => {
    expect(pathLength(half)).toBeCloseTo(Math.PI * 2, 9)
  })

  test('points and directions on it are exact', () => {
    const top = pointAt(half, Math.PI)
    expect(top.at[0]).toBeCloseTo(2, 9)
    expect(top.at[1]).toBeCloseTo(2, 9)
    expect(top.direction[0]).toBeCloseTo(1, 9)
    expect(top.direction[1]).toBeCloseTo(0, 9)

    // A quarter of the way, at 135° seen from the centre.
    const quarter = pointAt(half, Math.PI / 2)
    expect(quarter.at[0]).toBeCloseTo(2 - Math.SQRT2, 9)
    expect(quarter.at[1]).toBeCloseTo(Math.SQRT2, 9)
  })

  test('a negative bulge swells to the right', () => {
    const bottom = pointAt({ ...half, bulges: { 0: -1 } }, Math.PI)
    expect(bottom.at[0]).toBeCloseTo(2, 9)
    expect(bottom.at[1]).toBeCloseTo(-2, 9)
  })

  test('its short segments start and end on the arc and stay within the tolerance', () => {
    for (const tolerance of [0.05, 0.001]) {
      const points = flatten(half, false, tolerance)
      expect(points[0]).toEqual([0, 0])
      expect(points.at(-1)).toEqual([4, 0])
      for (const [i, [x, y]] of points.entries()) {
        expect(Math.hypot(x - 2, y)).toBeCloseTo(2, 9)
        const next = points[i + 1]
        if (!next) continue
        const middle = Math.hypot((x + next[0]) / 2 - 2, (y + next[1]) / 2)
        expect(2 - middle).toBeLessThanOrEqual(tolerance + 1e-12)
      }
    }
    expect(flatten(half, false)).toEqual(flatten(half, false))
  })
})

test('a closed path does not repeat its first point, and its last segment can be curved', () => {
  // A 4 m side closed by half a circle of radius 2 on its other side.
  const points = flatten({ points: [[0, 0], [4, 0]], bulges: { 1: -1 } }, true)
  expect(points[0]).toEqual([0, 0])
  expect(points[1]).toEqual([4, 0])
  expect(points.at(-1)).not.toEqual([0, 0])
  // π × 2² / 2 = 6,283 m²
  expect(area({ outer: points, holes: [] })).toBeCloseTo(6.283, 2)
})

test('holes are deducted from an area', () => {
  const outer: [number, number][] = [[0, 0], [5, 0], [5, 4], [0, 4]]
  const hole: [number, number][] = [[1, 1], [1, 2], [3, 2], [3, 1]]
  // 5 × 4 − 2 × 1
  expect(area({ outer, holes: [hole] })).toBeCloseTo(18, 9)
})
