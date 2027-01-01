import { describe, expect, test } from 'vitest'
import type { Point } from '../src/core'
import { areaUnder, heightAt } from '../src/roofs'
import type { BuiltRoof } from '../src/roofs/types'
import { areas, build, heights, lengths, thickness } from './roofs-sample'
import { isClosed, volume } from './shapes-building'

/** The heights of the top and of the underside at a place. */
const at = ({ surfaces }: BuiltRoof, ...point: Point) => surfaces.map((surface) => heightAt(surface, point))
const near = (...values: number[]) => values.map((value) => expect.closeTo(value, 6))

/** Upright, 0.20 m is this much at 30°, 45° and 60°. */
const [AT_30, AT_45, AT_60] = [30, 45, 60].map((angle) => 0.2 / Math.cos((angle * Math.PI) / 180)) as [number, number, number]
const TAN_30 = Math.tan(Math.PI / 6)

describe('two slopes on one straight front, 5 m each', () => {
  const points: Point[] = [[0, 0], [5, 0], [10, 0], [10, 6], [0, 6]]

  test('are two roofs side by side, with an upright step between them', () => {
    const roof = build(points, [30, 60, null, null, null], { layers: [0.2] })
    // At 3 m from the front: 3 × tan 30° and 3 × tan 60° higher.
    expect([at(roof, 2, 3), at(roof, 8, 3)]).toEqual([near(3 + 3 * TAN_30, 3 + 3 * TAN_30 - AT_30), near(3 + 3 / TAN_30, 3 + 3 / TAN_30 - AT_60)])
    // 30 m² × 0.231 + 30 m² × 0.400 = 18.93.
    expect(volume(roof.layers[0]!)).toBeCloseTo(30 * AT_30 + 30 * AT_60, 3)
    expect([areas(roof.surfaces[0]!), areas(roof.surfaces[1]!), lengths(roof, 'step').length]).toEqual([{ 0: 30, 1: 30 }, { 0: 30, 1: 30 }, 2])
    expect(roof.layers.every(isClosed)).toBe(true)
  })

  test('of 45° and 30° in front of one slope of 45°', () => {
    const roof = build(points, [45, 30, null, 45, null], { layers: [0.2] })
    expect([at(roof, 2, 3), at(roof, 8, 2)]).toEqual([near(6, 6 - AT_45), near(3 + 2 * TAN_30, 3 + 2 * TAN_30 - AT_30)])
    expect([thickness(roof), roof.layers.every(isClosed)]).toEqual([[0.231, 0.283], true])
    // The floor is at 2 m. At 3.7 m, the underside is 0.7 + 0.283 m inwards on both sides of the left half.
    const left = { outer: points.map(([x, y]): Point => [Math.min(x, 5), y]), holes: [] }
    expect(areaUnder(left, 2, 1.7, roof.ceiling).counted).toBeCloseTo(5 * (6 - 2 * (0.7 + AT_45)), 6)
  })

  test('with an overhang, whatever its size', () => {
    for (const overhang of [0.1, 0.5]) {
      const roof = build(points, [{ slope: 45, overhang }, { slope: 30, overhang }, null, { slope: 45, overhang }, null], { layers: [0.2] })
      expect([at(roof, 2, 1), at(roof, 8, 1)]).toEqual([near(4, 4 - AT_45), near(3 + TAN_30, 3 + TAN_30 - AT_30)])
      expect([at(roof, 2, -overhang / 2)[0], at(roof, 8, -overhang / 2)[0]]).toEqual(near(3 - overhang / 2, 3 - (overhang / 2) * TAN_30))
      expect([thickness(roof), roof.layers.every(isClosed)]).toEqual([[0.231, 0.283], true])
    }
  })

  test('stay two slopes when the front was not drawn quite straight', () => {
    for (const away of [0.009, 0.001, -0.001, -0.009]) {
      const bent: Point[] = [[0, away], [5, 0], [10, away], [10, 6], [0, 6]]
      const roof = build(bent, [45, 30, null, 45, null], { layers: [0.2] })
      expect([at(roof, 2, 2)[0], at(roof, 8, 2)[0]]).toEqual([expect.closeTo(5, 1), expect.closeTo(3 + 2 * TAN_30, 1)])
      expect([thickness(roof), roof.layers.every(isClosed)]).toEqual([[0.231, 0.283], true])
    }
  })
})

describe('sides on one line on both sides of a wing', () => {
  const T: Point[] = [[0, 0], [14, 0], [14, 6], [9, 6], [9, 13], [5, 13], [5, 6], [0, 6]]

  test('each keep their own slope, with and without an overhang', () => {
    for (const overhang of [0, 0.5]) {
      const roof = build(T, [45, null, 30, 45, null, 45, 45, null].map((slope) => ({ slope, overhang: slope === null ? 0 : overhang })), { layers: [0.2] })
      // 1 m from each of them.
      expect([at(roof, 12, 5)[0], at(roof, 2, 5)[0]]).toEqual(near(3 + TAN_30, 4))
      expect(thickness(roof)).toEqual([0.231, 0.283])
    }
  })

  test('are all named by the planes that rise from them', () => {
    const { surfaces } = build([[0, 0], [12, 0], [12, 6], [8, 6], [8, 9], [4, 9], [4, 6], [0, 6]], Array.from({ length: 8 }, () => 45), { layers: [0.2] })
    for (const surface of surfaces) expect(surface.flatMap(({ sides }) => sides).sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
  })
})

describe('a bay on the front of a house of 12 by 8 m at 45°', () => {
  const house = (width: number, depth: number, slope: number, layer: number) => {
    const [left, right] = [6 - width / 2, 6 + width / 2]
    const points: Point[] = [[0, 0], [12, 0], [12, 8], [right, 8], [right, 8 + depth], [left, 8 + depth], [left, 8], [0, 8]]
    return build(points, [45, null, 45, 45, slope, 45, 45, null], { layers: [layer] })
  }

  test('with a flatter front does not move the ridge', () => {
    for (const depth of [0.5, 1]) {
      for (const slope of [30, 40]) {
        const roof = house(3, depth, slope, 0.2)
        // Half of 8 m at 45°.
        expect([heights(roof, 'ridge')[1], lengths(roof, 'ridge')[0], at(roof, 1, 7)[0]]).toEqual([7, 12, expect.closeTo(4, 6)])
      }
    }
  })

  test('is built whatever its width, with layers as thick as they should be', () => {
    for (let width = 26; width <= 34; width++) {
      const roof = house(width / 10, 1, 30, 0.3)
      // 0.3 ÷ cos 30° and 0.3 ÷ cos 45°.
      expect([thickness(roof), roof.layers.every(isClosed)], `${width / 10} m`).toEqual([[0.346, 0.424], true])
    }
  })
})

test('a wing that is hardly longer than the house is wide has no thin place', () => {
  const points: Point[] = [[0, 0], [15.5, 0], [15.5, 5], [4, 5], [4, 6], [0, 6]]
  const roof = build(points, [30, 45, 45, 30, 30, 45], { layers: [0.3] })
  expect([thickness(roof), roof.layers.every(isClosed)]).toEqual([[0.346, 0.424], true])
})

describe('a corner cut off', () => {
  const house = (cut: number, slope: number, overhang: number) => {
    const points: Point[] = [[0, 0], [10, 0], [10, 8 - cut], [10 - cut, 8], [0, 8]]
    return build(points, [slope, slope, 20, slope, slope].map((own) => ({ slope: own, overhang })), { layers: [0.3] })
  }

  test('keeps its slope, however short it is and however far the overhang goes', () => {
    for (const [cut, slope, overhang] of [[0.5, 45, 0.8], [0.5, 45, 0.5], [0.5, 45, 0], [1, 60, 0.8]] as const) {
      const roof = house(cut, slope, overhang)
      // The edge is 3.00 m high in the middle of the cut, and the slope rises from there by tan 20° for each metre.
      const inwards = 0.1 / Math.SQRT2
      expect([at(roof, 10 - cut / 2, 8 - cut / 2)[0], at(roof, 10 - cut / 2 - inwards, 8 - cut / 2 - inwards)[0]]).toEqual(near(3, 3 + 0.1 * Math.tan(Math.PI / 9)))
      for (const surface of roof.surfaces) expect(areas(surface)[2], `${cut} ${slope} ${overhang}`).toBeGreaterThan(0)
      expect(roof.layers.every(isClosed)).toBe(true)
    }
  })
})
