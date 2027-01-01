import loadManifold from 'manifold-3d'
import { describe, expect, test } from 'vitest'
import type { Point } from '../src/core'
import type { Polygon } from '../src/plan'
import { aboveCeiling, areaUnder, heightAt, heightsAlong } from '../src/roofs'
import { build, RECTANGLE } from './roofs-sample'

/** 0.20 m thick at 45°: the underside is 0.283 m lower. Its ridge is at 6 − 0.283 m, its edge at 3 − 0.283 m. */
const DEPTH = 0.2 * Math.SQRT2
const gabled = build(RECTANGLE, [45, null, 45, null], { layers: [0.2] })
const near = (values: number[]) => values.map((value) => expect.closeTo(value, 6))
const box = (left: number, bottom: number, right: number, top: number): Polygon => ({ outer: [[left, bottom], [right, bottom], [right, top], [left, top]], holes: [] })

describe('the height of the underside', () => {
  test('at a place', () => {
    const at = (...point: Point) => heightAt(gabled.ceiling, point)
    expect([at(2, 0), at(2, 1), at(2, 3), at(2, 5)]).toEqual(near([3, 4, 6, 4].map((height) => height - DEPTH)))
    expect(at(2, 7)).toBe(null)
  })

  test('along a line that goes across the slopes', () => {
    expect(heightsAlong(gabled.ceiling, [2, -1], [2, 6])).toEqual([
      { from: expect.closeTo(1, 6), to: expect.closeTo(4, 6), low: expect.closeTo(3 - DEPTH, 6), high: expect.closeTo(6 - DEPTH, 6) },
      { from: expect.closeTo(4, 6), to: expect.closeTo(7, 6), low: expect.closeTo(6 - DEPTH, 6), high: expect.closeTo(3 - DEPTH, 6) },
    ])
  })

  test('along the edge, whichever way it goes', () => {
    for (const line of [[[0, 0], [10, 0]], [[10, 0], [0, 0]]] as const) {
      const [only, ...others] = heightsAlong(gabled.ceiling, [...line[0]], [...line[1]])
      expect([only?.low, only?.high, others.length]).toEqual([expect.closeTo(3 - DEPTH, 6), expect.closeTo(3 - DEPTH, 6), 0])
    }
  })

  test('along a line that is inside one wing and on the edge of another', () => {
    const { ceiling } = build([[0, 0], [12, 0], [12, 6], [6, 6], [6, 14], [0, 14]], [45, 45, 45, 45, 45, 45])
    // Up and down over the wing of 6 m, then along the edge, and from the right the other way round.
    const all = (from: Point, to: Point) => heightsAlong(ceiling, from, to).map(({ from: start, to: end, low, high }) => [start, end, low, high].map((value) => Math.round(value * 1e6) / 1e6))
    expect(all([0, 6], [12, 6])).toEqual([[0, 3, 3, 6], [3, 6, 6, 3], [6, 12, 3, 3]])
    expect(all([12, 6], [0, 6])).toEqual([[0, 6, 3, 3], [6, 9, 3, 6], [9, 12, 6, 3]])
  })
})

test('a gable wall is cut along the slopes', async () => {
  const library = await loadManifold()
  library.setup()
  const { Manifold, Mesh } = library
  const { positions, indices } = aboveCeiling(gabled, 9)
  const above = new Manifold(new Mesh({ numProp: 3, vertProperties: positions, triVerts: indices }))
  const wall = Manifold.cube([0.3, 6, 9])
  const cut = wall.subtract(above)
  // 0.30 m thick and 6 m long: a rectangle up to the edge, and a triangle 3 m high.
  expect([above.status(), cut.volume()]).toEqual(['NoError', expect.closeTo(0.3 * (6 * (3 - DEPTH) + 9), 3)])
  for (const solid of [above, wall, cut]) solid.delete()
})

describe('the area of a room under the slopes', () => {
  test('counts where the height that the architect gives is reached', () => {
    const { counted, low, lines } = areaUnder(box(0, 0, 10, 6), 2, 1.7, gabled.ceiling)
    // The floor is at 2 m. At 3.7 m, the underside is 0.7 + 0.283 m inwards on both sides.
    const inwards = 0.7 + DEPTH
    expect(counted).toBeCloseTo(10 * (6 - 2 * inwards), 6)
    expect([low.length, lines.length]).toEqual([2, 2])
    expect(lines.flat().map(([, y]) => Number(y.toFixed(3))).sort()).toEqual([0.983, 0.983, 5.017, 5.017])
  })

  test('of any shape', () => {
    // Against the edge at the left end, 4 m long, with a pillar where it is low: 4 × 3 − 0.983 × 4, without the pillar.
    const room = { outer: box(0, 0, 4, 3).outer, holes: [box(1, 0.2, 2, 0.7).outer.toReversed()] }
    const { counted, lines } = areaUnder(room, 2, 1.7, gabled.ceiling)
    expect(counted).toBeCloseTo(4 * (3 - 0.7 - DEPTH), 6)
    expect(lines.map(([from, to]) => Math.abs(to[0] - from[0]))).toEqual(near([4]))
  })

  test('is its whole area where nothing is low, and nothing where everything is', () => {
    expect(areaUnder(box(0, 2, 10, 4), 2, 1.7, gabled.ceiling)).toEqual({ counted: 20, low: [], lines: [] })
    expect(areaUnder(box(0, 2, 10, 4), 2, 5, gabled.ceiling).counted).toBeCloseTo(0, 6)
  })

  test('is larger under a dormer', () => {
    const dormer = { id: 'd', name: 'la lucarne', side: 0, position: 4, up: 0, width: 2, height: 2, walls: 0.1, front: null, sides: null, overhang: 0 }
    const { ceiling } = build(RECTANGLE, [45, null, 45, null], { layers: [0.2], dormers: [{ ...dormer, up: 0.1 * Math.SQRT2 }] })
    // Between its cheeks, 1.80 m wide, from behind its front: 0.983 − 0.2 m more in depth. Its ceiling is at 4.9 m.
    const counted = areaUnder(box(0, 0, 10, 6), 2, 1.7, ceiling).counted
    expect(counted).toBeCloseTo(10 * (6 - 2 * (0.7 + DEPTH)) + 1.8 * (0.5 + DEPTH), 6)
  })
})
