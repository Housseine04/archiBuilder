import { describe, expect, test } from 'vitest'
import type { Assembly, Element, Path, Point } from '../src/core/types'
import { elevationDrawing, planDrawing, type Drawing, type Mark } from '../src/draw'
import { createShaper } from '../src/shapes'
import { collisions } from './draw-collisions'
import { drawn, textsOf, withSettings, type Dot } from './draw-reading'
import { assembly, known, layer, loop, opening, room, slab, storey, wall } from './plan-building'

/** Curved walls in plan: their dimensions follow the arc, and nothing is drawn twice along it. */

const UP = { level: 'level', offset: known(2.8) }
const FACADE = assembly('facade', 0.34)
const project = (elements: Element[], assemblies: Assembly[] = [FACADE], scale = 50) => ({
  ...withSettings(storey(assemblies, elements.map((one) => (one.type === 'wall' ? { ...one, top: UP } : one))), { scales: { plan: scale, section: null, elevation: 50 } }),
  levels: { level: { id: 'level', name: 'Level', elevation: known(0) } },
})
const plan = (...given: Parameters<typeof project>): Drawing => drawn(planDrawing(project(...given), 'ground'))

/** 12 × 6 m inside, 0.34 m of wall around. The bottom side is curved. */
const CORNERS: Point[] = [[0, 0], [12, 0], [12, 6], [0, 6]]
const curved = (bulge: number): Element[] => loop(CORNERS, 'facade', 'left').map((one, i) => (i === 0 ? { ...one, path: { ...one.path, bulges: { 0: bulge } } } : one))
const openings = [
  opening('f1', 'w1', known(1.5), known(1.2)), opening('d1', 'w1', known(4), known(0.9), { kind: 'door', sill: known(0), height: known(2.1) }),
  opening('f2', 'w1', known(6), known(2.4)), opening('v1', 'w1', known(9.5), known(1), { kind: 'void', sill: known(0), height: known(2.1) }),
]

type Arc = Extract<Mark, { kind: 'arc' }>
const arcsOf = ({ marks }: Drawing) => marks.filter((mark): mark is Arc => mark.kind === 'arc' && mark.ink === 'dimension')
const metres = ({ origin, scale }: Drawing, [x, y]: Dot): Dot => [((x - origin[0]) * scale) / 1000, ((y - origin[1]) * scale) / 1000]
const figures = (drawing: Drawing) => textsOf(drawing.marks, 'dimension')
const radii = (drawing: Drawing) => figures(drawing).filter((text) => text.startsWith('R '))

/** The figures seen from a point, from its left to its right when it stands above them: how far away, and how far along an arc of 1 m. */
const seenFrom = (drawing: Drawing, [cx, cy]: Dot) => drawing.marks.flatMap((mark) => {
  if (mark.kind !== 'text' || mark.ink !== 'dimension') return []
  const [x, y] = metres(drawing, mark.at)
  return [{ text: mark.text, away: Math.hypot(x - cx, y - cy), angle: Math.atan2(y - cy, x - cx) }]
})

describe('a façade that swells outwards', () => {
  // Chord 12 m and bulge 0.6: the arrow is 0.6 × 6 = 3.60 m and the radius (6² + 3.6²) / (2 × 3.6) = 6.80 m. The centre is at y = 6.80 − 3.60 = 3.20.
  // The arc turns 4 × atan(0.6) = 2.162 rad, so it is 2.162 × 6.80 = 14.70 m long. It starts at the angle atan2(−3.2, −6).
  const drawing = plan([...curved(-0.6), ...openings, room('hall', [6, 3])])

  test('its openings are measured along the line of the wall, as they were given', () => {
    const start = Math.atan2(-3.2, -6)
    const along = seenFrom(drawing, [6, 3.2]).map(({ text, away, angle }) => ({ text, away, at: (angle - start) * 6.8 }))
    // Each length and its middle: 1.50 from the corner, a window of 1.20, and so on. 14.70 − 10.50 = 4.20 is left.
    const expected: [string, number][] = [
      ['1,50', 0.75], ['1,20', 2.1], ['1,30', 3.35], ['0,90', 4.45], ['1,10', 5.45], ['2,40', 7.2], ['1,10', 8.95], ['1,00', 10], ['4,20', 12.6],
    ]
    for (const [text, at] of expected) {
      const found = along.find((one) => one.text === text && Math.abs(one.at - at) < 0.05)
      expect(found, text).toBeDefined()
      // Outside the wall, whose outer face is 6.80 + 0.34 = 7.14 m from the centre.
      expect(found!.away).toBeGreaterThan(7.14)
    }
    expect(figures(drawing).filter((text) => text === '14,70')).toHaveLength(1)
  })

  test('its radius is written once, and says which face it is', () => {
    expect(radii(drawing)).toEqual(['R int. 6,80'])
  })

  test('the room behind it has its largest depth, wherever its name leaves room for the line', () => {
    // From the top of the arc at y = −3.60 to the wall at y = 6.00: 9.60 m. At 0.45 m from the middle, the line is 0.015 m shorter.
    for (const at of [[6, 3], [5.5, 1], [6.3, -1]] as Point[]) {
      const depths = figures(plan([...curved(-0.6), room('hall', at)])).filter((text) => text.startsWith('9,'))
      expect(depths, String(at)).toEqual(['9,60'])
    }
  })

  test('its chains are arcs around the same centre', () => {
    const arcs = arcsOf(drawing)
    expect(arcs).toHaveLength(2)
    for (const { centre, radius, from, to } of arcs) {
      expect(metres(drawing, centre)).toEqual([expect.closeTo(6, 6), expect.closeTo(3.2, 6)])
      expect((radius * 50) / 1000).toBeGreaterThan(7.14)
      // 4 × atan(0.6) = 123.86°, and two millimetres of paper at both ends at most.
      expect(to - from).toBeGreaterThan(123.85)
      expect(to - from).toBeLessThan(126)
    }
  })
})

describe('a façade that goes in', () => {
  // Chord 12 m and bulge 0.3: arrow 1.80 m, radius (36 + 3.24) / 3.6 = 10.90 m, centre at y = 1.80 − 10.90 = −9.10.
  const drawing = plan([...curved(0.3), ...openings, room('hall', [6, 4])])

  test('its chains stand in the hollow, outside the building', () => {
    expect(radii(drawing)).toEqual(['R int. 10,90'])
    const width = seenFrom(drawing, [6, -9.1]).find(({ text }) => text === '2,40')!
    // The outer face is 10.90 − 0.34 = 10.56 m from the centre.
    expect(width.away).toBeLessThan(10.56)
  })

  test('the chain of the side has no break where the curve ends', () => {
    // 12.00 + 2 × 0.34 = 12.68 m, below and above, in one piece.
    expect(figures(drawing).filter((text) => text === '12,68')).toHaveLength(2)
    expect(figures(drawing)).not.toContain('0,53')
  })
})

describe('where the line of the wall is', () => {
  const withLine = (line: 'left' | 'right' | 'centre') =>
    radii(plan(loop(CORNERS, 'facade', line).map((one, i) => (i === 0 ? { ...one, path: { ...one.path, bulges: { 0: -0.6 } } } : one))))

  test('the radius is the one that was given, on the face or in the middle', () => {
    expect(withLine('left')).toEqual(['R int. 6,80'])
    expect(withLine('right')).toEqual(['R ext. 6,80'])
    expect(withLine('centre')).toEqual(['R axe 6,80'])
  })
})

describe('a round tower of two walls', () => {
  const half = (id: string, from: Point, to: Point) => wall(id, { points: [from, to], bulges: { 0: -1 } }, 'thin')
  const drawing = plan([half('a', [-3, 0], [3, 0]), half('b', [3, 0], [-3, 0]), room('tower', [0, 0])], [assembly('thin', 0.145)])

  test('has its diameter on the four sides, without a break where the two walls meet', () => {
    // 2 × 3.00 + 0.145 = 6.145 m: a layer of 14.5 cm keeps its half centimetre.
    expect(figures(drawing).filter((text) => text === '6,145')).toHaveLength(4)
    // Half a circle along the middle: π × 3.00 = 9.42 m, twice, and the radius once for both.
    expect(figures(drawing).sort()).toEqual(['6,145', '6,145', '6,145', '6,145', '9,42', '9,42', 'R axe 3,00'])
  })
})

describe('a rounded corner', () => {
  const quarter = Math.tan(Math.PI / 8)
  const rounded = (scale: number) => plan([
    wall('a', { points: [[0, 0], [9, 0]] }, 'facade', 'left'), wall('b', { points: [[9, 0], [12, 3]], bulges: { 0: -quarter } }, 'facade', 'left'),
    wall('c', { points: [[12, 3], [12, 8], [0, 8], [0, 0]] }, 'facade', 'left'),
    opening('f', 'b', known(1.2), known(1.6)), room('hall', [5, 4]),
  ], [FACADE], scale)

  test('the straight part is measured up to the place where the curve begins', () => {
    const written = figures(rounded(50))
    // 9.00 + 0.34 = 9.34 and 3.00 + 0.34 = 3.34, which make 12.68. On the right 3.34 and 5.34 make 8.68.
    for (const figure of ['9,34', '12,68', '5,34', '8,68']) expect(written).toContain(figure)
    expect(written.filter((text) => text === '3,34')).toHaveLength(2)
    // A quarter of a circle of 3.00 m: π × 3 / 2 = 4.712. 1.20 + 1.60 + 1.91 = 4.71.
    for (const figure of ['1,20', '1,60', '1,91', '4,71', 'R int. 3,00']) expect(written).toContain(figure)
  })

  test.each([20, 50, 100, 200])('no text touches another one at 1:%i', (scale) => {
    expect(collisions(rounded(scale))).toEqual([])
  })
})

test.each([20, 50, 100, 200].flatMap((scale) => [-1, -0.6, -0.3, 0.3, 0.6].map((bulge) => [bulge, scale] as const)))(
  'no text touches another one around a façade with a bulge of %d at 1:%i', (bulge, scale) => {
    expect(collisions(plan([...curved(bulge), ...openings, room('hall', [6, 5])], [FACADE], scale))).toEqual([])
  })

test('the edge of a floor that follows a curved wall is not drawn again in its openings', () => {
  const outline: Path = { points: CORNERS, bulges: { 0: -0.6 } }
  const drawing = plan([...curved(-0.6), ...openings, slab('floor', outline, { assembly: 'facade' }), room('hall', [6, 3])])
  // The centre of the arc is at 6, 3.20 and its radius is 6.80.
  const along = drawing.marks.flatMap((mark) => (mark.kind === 'line'
    && mark.points.every((point) => Math.abs(Math.hypot(metres(drawing, point)[0] - 6, metres(drawing, point)[1] - 3.2) - 6.8) < 0.002) ? [mark.ink] : []))
  // One line for each opening, drawn by the opening, and dashed under the lintel of the one that has nothing in it.
  expect(along.sort()).toEqual(['above', 'far-edge', 'far-edge', 'far-edge'])
})

test.each([-1, -0.8, -0.6, -0.3, 0.3])('a curved façade is filled everywhere between its openings, with a bulge of %d', async (bulge) => {
  const layers = assembly('facade', layer('finish', 0.01), 0.19, layer('insulation', 0.12), layer('finish', 0.02))
  const parts = openings.map((one) => (one.type === 'opening' && one.kind === 'door' ? { ...one, leaf: { hinge: 'start', side: 'left' } as const } : one))
  const south = { ...project([...curved(bulge), ...parts], [layers]), elevations: { south: { id: 'south', name: 'South', towards: 90 } } }
  const shaper = await createShaper()
  shaper.update(south)
  const drawing = drawn(elevationDrawing(south, 'south', shaper.all()))
  const filled = drawing.marks.flatMap((mark) => (mark.kind === 'area' && mark.ink === 'finish' ? [mark.rings] : []))
  const isFilled = ([x, y]: Dot) => filled.some((rings) => rings.flatMap((ring) => ring.map((from, i) => [from, ring[(i + 1) % ring.length]!] as const))
    .filter(([a, b]) => a[1] > y !== b[1] > y && x < a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1])).length % 2 === 1)
  // The façade is 12.68 m long and 2.80 m high: looked at every 10 cm, 5 cm from its edges. In metres of the building on paper at 1:50, 1 m is 20 mm.
  const bare: Dot[] = []
  const left = Math.min(...filled.flat(2).map(([x]) => x))
  for (let u = 0.05; u < 12.68; u += 0.1) for (let v = 0.05; v < 2.8; v += 0.1) if (!isFilled([left + u * 20, drawing.origin[1] + v * 20])) bare.push([u, v])
  expect(bare).toEqual([])
})
