import { describe, expect, test } from 'vitest'
import type { Path, Point } from '../src/core'
import { given, unknown } from './core-sample'
import { at, box, element, extent, isClosed, path, pieces, shapesOf, topAt, volume } from './shapes-building'

describe('a slab', () => {
  test('of 6,00 × 4,00 m with a hole of 2,00 × 1,00 m, layer by layer from the top', async () => {
    const shapes = await shapesOf(element('slab', 's', { outline: box(0, 0, 6, 4), holes: [box(1, 1, 3, 2)], assembly: 'deck', top: at('above') }))
    const [oak, concrete] = shapes.get('s')!.pieces
    // 24.00 − 2.00 = 22.00 m², times 0.02 m and 0.18 m.
    expect(volume(oak!)).toBeCloseTo(0.44, 5)
    expect(volume(concrete!)).toBeCloseTo(3.96, 5)
    expect([oak!.finish, extent(oak!).z, extent(concrete!).z]).toEqual(['oak', [2.98, 3], [2.8, 2.98]])
    expect([oak!, concrete!].every(isClosed)).toBe(true)
  })

  test('with holes that touch its edge, overlap or go past it', async () => {
    const holes = [box(4, 3, 6, 4), box(1, 1, 3, 2), box(2, 1, 4, 2), box(-1, 3, 1, 5)]
    const shapes = await shapesOf(element('slab', 's', { outline: box(0, 0, 6, 4), holes, assembly: 'deck', top: at('above') }))
    // 24.00 − 2.00 − 3.00 − 1.00 = 18.00 m², times 0.20 m.
    expect(volume(...shapes.get('s')!.pieces)).toBeCloseTo(3.6, 5)
    expect(shapes.get('s')!.pieces.every(isClosed)).toBe(true)
  })

  test('without a height is its outline, holes included', async () => {
    const shapes = await shapesOf(element('slab', 's', { name: 'Dalle', outline: box(0, 0, 6, 4), holes: [box(1, 1, 3, 2)], assembly: 'deck', top: at('above', unknown) }))
    const { pieces: made, outline, incomplete } = shapes.get('s')!
    expect([made.length, outline?.z, outline?.polygon.holes.length]).toEqual([0, null, 1])
    expect(incomplete).toEqual(["La dalle « Dalle » n'a pas encore de volume : il manque le décalage de son dessus."])
  })
})

test('a roof with slopes is shown flat for now, and says so', async () => {
  const roof = { name: 'Toit', outline: box(0, 0, 6, 4), holes: [], assembly: 'deck', top: at('above') }
  const shapes = await shapesOf(element('roof', 'flat', { ...roof, slopes: {} }), element('roof', 'pitched', { ...roof, slopes: { 0: given(35) } }))
  // 24.00 m² × 0.20 m.
  expect(volume(...shapes.get('flat')!.pieces)).toBeCloseTo(4.8, 5)
  expect(shapes.get('pitched')).toMatchObject({
    pieces: [], outline: { z: 3 }, incomplete: ["Le toit « Toit » n'a pas encore de volume : les toits en pente ne sont pas encore dessinés en 3D."],
  })
})

test('a pillar, a lift shaft and a footing are blocks between their heights', async () => {
  const shapes = await shapesOf(
    element('pillar', 'p', { outline: box(0, 0, 0.3, 0.4), base: at('floor'), top: at('above', -0.2), finish: 'steel' }),
    element('lift', 'l', { outline: box(2, 0, 3.6, 1.9), base: at('floor'), top: at('above') }),
    element('footing', 'f', { outline: box(-0.2, -0.2, 0.5, 0.6), top: at('floor', -0.3), depth: given(0.4) }),
  )
  // 0.30 × 0.40 × 2.80 m, 1.60 × 1.90 × 3.00 m and 0.70 × 0.80 × 0.40 m.
  expect(['p', 'l', 'f'].map((id) => Number(volume(...shapes.get(id)!.pieces).toFixed(4)))).toEqual([0.336, 9.12, 0.224])
  expect(extent(...shapes.get('f')!.pieces).z).toEqual([-0.7, -0.3])
  expect(shapes.get('p')!.pieces[0]!.finish).toBe('steel')
})

describe('a railing', () => {
  const railing = (style: string) => element('railing', 'r', { path: path([0, 0], [3, 0], [3, 2]), base: at('floor'), height: given(1.1), style, finish: style === 'glass' ? 'glass' : 'steel' })

  test.each(['bars', 'glass', 'solid'])('%s: follows its line up to its height', async (style) => {
    const shape = (await shapesOf(railing(style))).get('r')!
    const { x, y, z } = extent(...shape.pieces)
    expect(z).toEqual([0, 1.1])
    expect([x[0], y[1]]).toEqual([0, 2])
    expect(shape.pieces.every(isClosed)).toBe(true)
  })

  test('nothing wider than 11 cm passes between its bars', async () => {
    const [metal] = (await shapesOf(railing('bars'))).get('r')!.pieces
    // Along the first side, 0.50 m above the floor, every place that is full.
    const full: number[] = []
    for (let i = 0; i < metal!.positions.length; i += 3) {
      const [x, y, z] = [metal!.positions[i]!, metal!.positions[i + 1]!, metal!.positions[i + 2]!]
      if (Math.abs(y) < 0.03 && z > 1.07 && z < 1.09) full.push(x)
    }
    full.sort((a, b) => a - b)
    expect(Math.max(...full.slice(1).map((x, i) => x - full[i]!))).toBeLessThan(0.11)
  })
})

describe('a stair', () => {
  const stair = (line: Path, own: Record<string, unknown> = {}) => element('stair', 's', {
    name: 'Escalier', path: line, width: given(1), risers: given(16), from: at('floor'), to: at('above'), thickness: given(0.15), ...own,
  })
  const treadsAlong = (solid: Parameters<typeof topAt>[0], places: Point[]) => places.map((place) => topAt(solid, place)!)

  test('straight: 16 risers of 0,1875 m and 15 equal goings', async () => {
    // 4.20 m / 15 = 0.28 m a going, and 3.00 m / 16 = 0.1875 m a riser.
    const [solid] = (await shapesOf(stair(path([0, 0], [4.2, 0])))).get('s')!.pieces
    const heights = treadsAlong(solid!, Array.from({ length: 15 }, (_, i) => [0.28 * i + 0.14, 0]))
    heights.forEach((height, i) => expect(height).toBeCloseTo((i + 1) * 0.1875, 5))
    // Just before and just after the seventh riser.
    expect(treadsAlong(solid!, [[0.28 * 6 - 0.001, 0.3], [0.28 * 6 + 0.001, -0.3]]).map((height) => height / 0.1875)).toEqual([expect.closeTo(6, 4), expect.closeTo(7, 4)])

    // Steps: 15 triangles of 0.28 × 0.1875 / 2 = 0.39375 m². Waist: 0.15 m square to a slope of √(0.28² + 0.1875²) = 0.33698 m for
    // 0.28 m, so 0.18053 m high along 4.20 m, less the triangle under the floor: 0.18053² × 0.28 / 0.1875 / 2 = 0.02433 m². 1.00 m wide.
    expect(volume(solid!)).toBeCloseTo(0.39375 + 0.18053 * 4.2 - 0.02433, 3)
    expect(isClosed(solid!)).toBe(true)
    // The last riser is the edge of the floor above.
    expect(extent(solid!)).toEqual({ x: [0, 4.2], y: [-0.5, 0.5], z: [0, 2.8125] })
  })

  test('with two turns: the goings stay equal on the centre line, and nothing passes the walls around it', async () => {
    // 1.50 + 1.20 + 1.50 = 4.20 m, so 0.28 m a going again.
    const line = path([0, 0], [0, 1.5], [1.2, 1.5], [1.2, 0])
    const [solid] = (await shapesOf(stair(line))).get('s')!.pieces
    const along = (distance: number): Point => (distance < 1.5 ? [0, distance] : distance < 2.7 ? [distance - 1.5, 1.5] : [1.2, 4.2 - distance])
    for (let i = 0; i < 15; i++) {
      const heights = treadsAlong(solid!, [along(0.28 * i + 0.005), along(0.28 * i + 0.275)])
      for (const height of heights) expect(height).toBeCloseTo((i + 1) * 0.1875, 5)
    }
    // Half of its width, 0.50 m, on each side of the line, in the corners too.
    expect(extent(solid!)).toEqual({ x: [-0.5, 1.7], y: [0, 2], z: [0, 2.8125] })
    expect(isClosed(solid!)).toBe(true)
  })

  test('curved: it follows its line', async () => {
    // Half a circle of radius 1.50 m: 4.712 m, so 0.314 m a going.
    const [solid] = (await shapesOf(stair({ points: [[1.5, 0], [-1.5, 0]], bulges: { 0: -1 } }))).get('s')!.pieces
    const angle = (i: number) => ((i + 0.5) / 15) * Math.PI
    const heights = treadsAlong(solid!, Array.from({ length: 15 }, (_, i) => [1.5 * Math.cos(angle(i)), 1.5 * Math.sin(angle(i))]))
    heights.forEach((height, i) => expect(height).toBeCloseTo((i + 1) * 0.1875, 5))
    expect(isClosed(solid!)).toBe(true)
  })

  test('without its number of risers, or too tight for its width, it is only an outline', async () => {
    const unfinished = (await shapesOf(stair(path([0, 0], [4.2, 0]), { risers: unknown }))).get('s')!
    expect([unfinished.pieces.length, unfinished.outline?.polygon.outer.length]).toEqual([0, 4])
    expect(unfinished.incomplete).toEqual(["L'escalier « Escalier » n'a pas encore de volume : il manque son nombre de contremarches."])
    const tight = (await shapesOf(stair(path([0, 0], [0, 1.5], [0.6, 1.5], [0.6, 0])))).get('s')!
    expect(tight.incomplete).toEqual(["L'escalier « Escalier » n'a pas encore de volume : son tracé tourne trop court pour sa largeur."])
  })

  test('is made of steps', async () => {
    expect(pieces((await shapesOf(stair(path([0, 0], [4.2, 0])))).get('s'), 'step')).toHaveLength(1)
  })
})
