import { describe, expect, test } from 'vitest'
import type { Point } from '../src/core'
import { aboveCeiling } from '../src/roofs'
import { buildRoof } from '../src/roofs/build'
import { areas, build, form, heights, lengths, RECTANGLE, TOP } from './roofs-sample'
import { extent, isClosed, triangles, volume } from './shapes-building'

/** What is between the height of the edge and the underside, over a surface in square metres. */
const attic = (roof: ReturnType<typeof build>, surface: number) => surface * 10 - volume(aboveCeiling(roof, TOP + 10))

describe('over 10 by 6 m, at 45°', () => {
  test('two slopes meet at a ridge 3 m above the edge', () => {
    const roof = build(RECTANGLE, [45, null, 45, null])
    expect([lengths(roof, 'ridge'), heights(roof, 'ridge')]).toEqual([[10], [6, 6]])
    // Four edges of √(3² + 3²) = 4.243 m on the gables.
    expect([lengths(roof, 'eaves'), lengths(roof, 'verge')]).toEqual([[10, 10], [4.243, 4.243, 4.243, 4.243]])
    // 6 × 3 ÷ 2 × 10.
    expect(attic(roof, 60)).toBeCloseTo(90, 3)
  })

  test('four slopes meet at a ridge of 10 − 3 − 3 m, and at four hips', () => {
    const roof = build(RECTANGLE, [45, 45, 45, 45])
    expect([lengths(roof, 'ridge'), heights(roof, 'ridge')]).toEqual([[4], [6, 6]])
    // √(3² + 3² + 3²).
    expect(lengths(roof, 'hip')).toEqual([5.196, 5.196, 5.196, 5.196])
    // Long sides (10 + 4) ÷ 2 × 3, short ones 6 × 3 ÷ 2.
    expect(areas(roof.surfaces[0]!)).toEqual({ 0: 21, 1: 9, 2: 21, 3: 9 })
    // A prism of 4 m, and two half pyramids: 9 × 4 + 6 × 6 × 3 ÷ 3.
    expect(attic(roof, 60)).toBeCloseTo(72, 3)
  })

  test('one slope goes up to the other side', () => {
    const roof = build(RECTANGLE, [30, null, null, null])
    // 6 × tan 30°.
    expect(extent(aboveCeiling(roof, 20)).z[0]).toBe(3)
    expect(heights(roof, 'verge')).toEqual([3, 6.464])
    expect(attic(roof, 60)).toBeCloseTo((6 * 6 * Math.tan(Math.PI / 6)) / 2 * 10, 3)
  })

  test('slopes cut flat 2 m above the edge leave a flat of 6 by 2 m', () => {
    const roof = build(RECTANGLE, [45, 45, 45, 45], { flatAbove: 2 })
    expect(areas(roof.surfaces[0]!)).toMatchObject({ flat: 12, 0: 16, 1: 8 })
    expect([lengths(roof, 'ridge'), lengths(roof, 'break'), heights(roof, 'break')]).toEqual([[], [6, 6, 2, 2], [5, 5]])
  })

  test('a half hip starts on a gable of 2 m', () => {
    const roof = build(RECTANGLE, [45, { slope: 45, gable: 2 }, 45, { slope: 45, gable: 2 }])
    // The ridge is 3 m high: each hip takes its last metre.
    expect(lengths(roof, 'ridge')).toEqual([8])
    expect(lengths(roof, 'hip')).toEqual([1.732, 1.732, 1.732, 1.732])
    // At 2 m, the slopes are 6 − 2 × 2 m apart.
    expect(lengths(roof, 'eaves')).toEqual([10, 10, 2, 2])
  })
})

test('slopes of 60° and 30° on one side make a mansard', () => {
  const side = { slope: 60, upper: { from: 3, slope: 30 } }
  const roof = build([[0, 0], [10, 0], [10, 8], [0, 8]], [side, null, side, null])
  // 3 ÷ tan 60° = 1.732 m inwards, then (4 − 1.732) × tan 30° = 1.309 m more.
  expect([lengths(roof, 'break'), heights(roof, 'break'), heights(roof, 'ridge')]).toEqual([[10, 10], [6, 6], [7.309, 7.309]])
  expect(areas(roof.surfaces[0]!)).toEqual({ 0: 17.321, "0'": 22.679, 2: 17.321, "2'": 22.679 })
})

test('slopes of 30° and 60° meet where they have the same height', () => {
  const roof = build([[0, 0], [10, 0], [10, 8], [0, 8]], [30, null, 60, null])
  // x × tan 30° = (8 − x) × tan 60° at x = 6, so 6 × 0.577 = 3.464 m above the edge.
  expect([areas(roof.surfaces[0]!), heights(roof, 'ridge')]).toEqual([{ 0: 60, 2: 20 }, [6.464, 6.464]])
})

describe('wings', () => {
  const L: Point[] = [[0, 0], [12, 0], [12, 6], [6, 6], [6, 14], [0, 14]]

  test('of the same width, at right angles: one valley, and hips elsewhere', () => {
    const roof = build(L, L.map(() => 45))
    expect([lengths(roof, 'ridge'), lengths(roof, 'valley')]).toEqual([[8, 6], [5.196]])
    expect(lengths(roof, 'hip')).toEqual([5.196, 5.196, 5.196, 5.196, 5.196])
  })

  test('with gables at their ends', () => {
    const roof = build(L, [45, null, 45, 45, null, 45])
    expect([lengths(roof, 'ridge'), lengths(roof, 'valley'), lengths(roof, 'hip')]).toEqual([[11, 9], [5.196], [5.196]])
  })

  test('of which one is narrower: its ridge ends on the slope of the other', () => {
    const T: Point[] = [[0, 0], [14, 0], [14, 6], [9, 6], [9, 13], [5, 13], [5, 6], [0, 6]]
    const roof = build(T, [45, null, 45, 45, null, 45, 45, null])
    // The wing is 4 m wide, so its ridge is 2 m high and goes 2 m over the slope of the other.
    expect(lengths(roof, 'ridge')).toEqual([14, 9])
    expect([heights(roof, 'ridge'), lengths(roof, 'valley')]).toEqual([[5, 6], [3.464, 3.464]])
  })

  test('around a courtyard: the slopes of its sides go up to a ridge all around', () => {
    const roof = build([[0, 0], [20, 0], [20, 16], [0, 16]], Array.from({ length: 8 }, () => 45), { holes: [[[6, 6], [6, 10], [14, 10], [14, 6]]] })
    // 6 m wide, ridge at 3 m: 14 and 10 m long.
    expect([lengths(roof, 'ridge'), heights(roof, 'ridge')]).toEqual([[14, 14, 10, 10], [6, 6]])
    expect([lengths(roof, 'hip'), lengths(roof, 'valley')]).toEqual([[5.196, 5.196, 5.196, 5.196], [5.196, 5.196, 5.196, 5.196]])
  })

  test('around a courtyard of 1 m that the overhangs cover: they stop upright against each other', () => {
    const overhangs = [0, 0.25, 0.25, 0.75, 0.25, 0, 0.75, 0.5]
    const roof = build([[0, 0], [9, 0], [9, 9], [0, 9]], overhangs.map((overhang) => ({ slope: 45, overhang })), { holes: [[[5, 5], [5, 6], [6, 6], [6, 5]]], layers: [0.3] })
    // 0.25 + 0.75 m from the two sides across: nothing is left open. In all (0.75 + 9 + 0.25) × (9 + 0.25) m².
    expect(volume(roof.layers[0]!)).toBeCloseTo(92.5 * 0.3 * Math.SQRT2, 3)
    expect([isClosed(roof.layers[0]!), lengths(roof, 'step').length > 0]).toEqual([true, true])
  })

  test('with an oblique end: the hips follow the angles in plan', () => {
    const points: Point[] = [[0, 0], [13, 0], [10, 6], [0, 6]]
    const roof = build(points, [45, 45, 45, null])
    // The oblique side is 1 in 2 away from the perpendicular, so the point 3 m from it and from both long sides is at
    // x = 11.5 − 3 × √(1 + 0.5²) = 8.146.
    expect(lengths(roof, 'ridge')).toEqual([8.146])
  })
})

describe('layers', () => {
  test('are measured at right angles to the slope', () => {
    const roof = build(RECTANGLE, [45, 45, 45, 45], { layers: [0.05, 0.2] })
    // Upright, a layer is √2 times thicker, over 60 m².
    expect(roof.layers.map((layer) => Number(volume(layer).toFixed(3)))).toEqual([4.243, 16.971])
    expect(roof.layers.every(isClosed)).toBe(true)
    // 6 triangles above, 6 below, and 2 for each upright edge.
    expect(roof.layers.map((layer) => triangles(layer))).toEqual([20, 20])
  })

  test('of which slopes differ: each one goes down by its own thickness', () => {
    const { surfaces } = build([[0, 0], [10, 0], [10, 8], [0, 8]], [30, null, 60, null], { layers: [0.3] })
    // Planes 0.3 ÷ cos 30° = 0.346 and 0.3 ÷ cos 60° = 0.6 m lower:
    // −0.346 + 0.577 x = −0.6 + 1.732 (8 − x) at x = (13.856 − 0.254) ÷ 2.309 = 5.890.
    expect(areas(surfaces[1]!)).toEqual({ 0: 58.902, 2: 21.098 })
  })

  test('end upright, or at right angles to the slope', () => {
    const points: Point[] = [[0, 0], [10, 0], [10, 8], [0, 8]]
    const [plumb, square] = (['plumb', 'square'] as const).map((eaves) => build(points, [45, null, 45, null], { layers: [0.2], eaves }))
    // 80 × 0.2 × √2, and for each half a slab whose top is 5.657 m long and whose bottom is 0.2 m shorter.
    expect(volume(plumb!.layers[0]!)).toBeCloseTo(22.627, 3)
    expect(volume(square!.layers[0]!)).toBeCloseTo(2 * 10 * 0.2 * (5.657 + 5.457) / 2, 2)
    // The lowest point of the underside: 0.2 × √2 under the edge, or 0.2 × cos 45°.
    expect([plumb!, square!].map(({ layers }) => extent(...layers).z[0])).toEqual([2.7172, 2.8586])
    expect(isClosed(square!.layers[0]!)).toBe(true)
  })

  test('go past the edge, lower where there is a slope', () => {
    const { layers, lines } = build(RECTANGLE, [{ slope: 45, overhang: 0.5 }, { overhang: 0.3 }, { slope: 45, overhang: 0.5 }, null], { layers: [0.2] })
    const { x, y, z } = extent(...layers)
    expect([x, y]).toEqual([[0, 10.3], [-0.5, 6.5]])
    // 0.5 m lower for the overhang and 0.2 × √2 m for the layer. The ridge does not move.
    expect(z).toEqual([2.2172, 6])
    expect(lengths({ lines }, 'eaves')).toEqual([10.3, 10.3])
  })
})

test('what cannot be built says why', () => {
  const reason = (...own: Parameters<typeof form>) => {
    const answer = buildRoof(form(...own))
    return answer.ok ? '' : answer.reason
  }
  const L: Point[] = [[0, 0], [12, 0], [12, 6], [6, 6], [6, 14], [0, 14]]
  // Both slopes rise from the end of one wing, so nothing covers the other one.
  expect(reason(L, [null, 45, 45, null, null, null])).toBe("une partie de sa surface n'est couverte par aucune pente")
  expect(reason(L, [45, null, 45, null, null, null], { layers: [0.2], eaves: 'square' })).toBe("un pignon touche un angle rentrant, où des égouts ne peuvent pas être coupés d'équerre")
  // At 45° and 30°, the ends of a layer of 0.20 m are 0.141 and 0.100 m behind the edge.
  expect(reason([[0, 0], [5, 0], [10, 0], [10, 6], [0, 6]], [45, 30, null, 45, null], { layers: [0.2], eaves: 'square' }))
    .toBe("sur une même façade, des pentes différentes ne peuvent pas avoir des égouts coupés d'équerre")
  // Under 0.5 m, the corner cut off over 7 cm is not there any more.
  const cut: Point[] = [[0, 0], [10, 0], [10.05, 0.05], [10.05, 8], [0, 8]]
  expect(reason(cut, [45, 45, 45, 45, 45], { layers: [0.5], eaves: 'square' })).toBe("un de ses côtés est trop court pour des égouts coupés d'équerre")
})
