import { beforeAll, describe, expect, test } from 'vitest'
import { elevationDrawing, planDrawing, roofPlan, sectionDrawing, type Drawing, type Ink, type Mark } from '../src/draw'
import { ringsOf } from '../src/draw/paper'
import { sampleVilla } from '../src/samples/villa'
import { createShaper } from '../src/shapes'
import type { Shape } from '../src/shapes/types'
import { add, given } from './core-sample'
import { drawn, lengthOf, segmentsOf, textsOf, withSettings, type Dot } from './draw-reading'
import { ground, halvesIn } from './land-house'
import { at, box, gallery, house, path, room, shell, slab, wall } from './levels-house'
import { wholeHouse } from './whole-house'

/** What an architect sees at once on a sheet: smudged lines, texts on lines, marks at a wrong place. */

type Segment = [Dot, Dot]

const layer = (role: string, thickness: number) => ({ name: role, role, thickness: given(thickness) })
const insulated = add('assemblies', { id: 'insulated', name: 'Mur isolé', layers: [layer('structure', 0.2), layer('insulation', 0.1)] })

/** The straight pieces of some lines on paper, in millimetres. */
const strokes = (marks: readonly Mark[], ...inks: Ink[]): Segment[] => marks.flatMap((mark) => (mark.kind === 'line' && inks.includes(mark.ink)
  ? mark.points.slice(1).map((to, i): Segment => [mark.points[i]!, to]).concat(mark.closed ? [[mark.points.at(-1)!, mark.points[0]!]] : []) : []))

const pointsAlong = ([[x, y], [u, v]]: Segment, step: number): Dot[] => {
  const count = Math.ceil(Math.hypot(u - x, v - y) / step)
  return Array.from({ length: count + 1 }, (_, i): Dot => [x + ((u - x) * i) / count, y + ((v - y) * i) / count])
}

const distance = ([x, y]: Dot, [[a, b], [c, d]]: Segment): number => {
  const along = Math.max(0, Math.min(1, ((x - a) * (c - a) + (y - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2 || 1)))
  return Math.hypot(x - a - along * (c - a), y - b - along * (d - b))
}

/** The length of some lines that runs on top of others. Crossing one takes no more than a tenth of a millimetre on each side. */
const doubled = (lines: readonly Segment[], others: readonly Segment[]): number => lines.reduce((total, line) => {
  const points = pointsAlong(line, 0.25).map((point) => others.some((other) => distance(point, other) < 0.05))
  return total + points.filter((isOn, i) => isOn && points[i - 1] && points[i + 1]).length * 0.25
}, 0)

const textOf = ({ marks }: Drawing, text: string) => {
  const found = marks.flatMap((mark) => (mark.kind === 'text' && mark.text === text ? [mark] : []))
  expect(found, text).toHaveLength(1)
  return found[0]!
}

/** The smallest distance from the rectangle of a text to some lines, in millimetres. */
function around(mark: Mark, lines: readonly Segment[]): number {
  const corners = ringsOf(mark)[0]!.points
  const sides = corners.map((from, i): Segment => [from, corners[(i + 1) % 4]!])
  const isIn = ([x, y]: Dot) => sides.every(([[a, b], [c, d]]) => (c - a) * (y - b) - (d - b) * (x - a) > 0)
  return Math.min(...lines.flatMap((one) => pointsAlong(one, 0.25).map((point) => (isIn(point) ? 0 : Math.min(...sides.map((side) => distance(point, side)))))))
}

let whole: { shapes: ReadonlyMap<string, Shape>; project: ReturnType<typeof wholeHouse> }
beforeAll(async () => {
  const project = wholeHouse()
  const shaper = await createShaper()
  shaper.update(project)
  whole = { project, shapes: shaper.all() }
}, 30_000)

describe('the insulation', () => {
  test('follows a round wall from one of its faces to the other', () => {
    // The inner face goes through (0 ; 0) and (12 ; 0), 3 m lower in the middle: bulge -3 / 6 = -0,5.
    // Radius (6² + 3²) / (2 × 3) = 7,50 m, centre (6 ; 4,50). The insulation is from 7,70 to 7,80 m, behind 0,20 m of concrete.
    const round = wall('round', [0, 0], [12, 0], { path: { points: [[0, 0], [12, 0]], bulges: { 0: -0.5 } }, assembly: 'insulated' })
    const plan = drawn(planDrawing(house(insulated, ...shell('wall').slice(1), round), 'rdc'))
    const sign = segmentsOf(plan, 'insulation').flat().map(([x, y]) => Math.hypot(x - 6, y - 4.5))
    expect(Math.min(...sign)).toBeGreaterThan(7.7 - 0.003)
    expect(Math.max(...sign)).toBeLessThan(7.8 + 0.003)
    // It goes all the way: between its ends it turns at least every 2 mm of paper, or 0,10 m, along 2 × 7,75 × 0,9273 = 14,4 m.
    expect(sign.length).toBeGreaterThan(2 * 144)
  })

  test('stays in the wall at an oblique corner', () => {
    const walls = [wall('a', [0, 0], [6, 0], { assembly: 'insulated' }), wall('b', [6, 0], [9, 4], { assembly: 'insulated' })]
    const plan = drawn(planDrawing(house(insulated, ...walls), 'rdc'))
    // Outwards from the inner faces y = 0 and 4 x - 3 y = 24, whose normal has the length 5.
    const out = segmentsOf(plan, 'insulation').flat().map(([x, y]) => Math.max(-y, (4 * x - 3 * y - 24) / 5))
    expect(out.length).toBeGreaterThan(50)
    expect(Math.min(...out)).toBeGreaterThan(0.2 - 0.003)
    expect(Math.max(...out)).toBeLessThan(0.3 + 0.003)
  })
})

describe('one line is drawn once', () => {
  test.each(['ground', 'first', 'second'])('no dashes along a full line on the plan %s of the villa', (storey) => {
    const { marks } = drawn(planDrawing(sampleVilla(), storey))
    expect(doubled(strokes(marks, 'above', 'hidden'), strokes(marks, 'cut', 'edge', 'far-edge', 'opening'))).toBeLessThan(0.5)
  })

  test('a limit between two rooms is not drawn on the edge of a floor', () => {
    // The mezzanine begins at x = 7, where the limit is. The edge of the floor is there alone: 6 m.
    const plan = drawn(planDrawing(gallery(add('elements', { id: 'line', type: 'limit', storey: 'et', path: path([7, 0], [7, 6]) })), 'et'))
    const there = segmentsOf(plan, 'edge').filter((ends) => ends.every(([x, y]) => Math.abs(x - 7) < 1e-6 && y > -1e-6 && y < 6 + 1e-6))
    expect(lengthOf(there)).toBeCloseTo(6, 6)
  })

  test('a straight edge of a façade has no joints', () => {
    const { marks } = drawn(elevationDrawing(whole.project, 'south', whole.shapes))
    const joints = (['edge', 'far-edge'] as const).flatMap((ink) => {
      const ends = strokes(marks, ink).flatMap(([a, b]) => [{ at: a, to: b }, { at: b, to: a }].map(({ at: [x, y], to: [u, v] }) => {
        const length = Math.hypot(u - x, v - y)
        return { x, y, dx: (u - x) / length, dy: (v - y) / length }
      }))
      expect(ends.length).toBeGreaterThan(20)
      // Two strokes that leave the same place in opposite directions.
      return ends.filter((one) => ends.some((other) => Math.hypot(one.x - other.x, one.y - other.y) < 0.001 && one.dx * other.dx + one.dy * other.dy < -1 + 1e-9))
    })
    expect(joints).toEqual([])
  })
})

describe('a stair that the plane cuts', () => {
  // It goes up from x = 1,96 to the wall at x = 0, 1 m wide around y = 2. Its break line goes 1,6 mm of paper, or 8 cm, past its sides.
  const plan = () => segmentsOf(drawn(planDrawing(whole.project, 'ground')), 'edge').flat().filter(([x, y]) => x > -0.33 && x < 0.5 && y > 1.4 && y < 2.6)

  test('has a break line that does not enter the wall', () => {
    const points = plan()
    expect(Math.min(...points.map(([, y]) => y))).toBeCloseTo(1.42, 6)
    expect(Math.max(...points.map(([, y]) => y))).toBeCloseTo(2.58, 6)
    // The wall is covered with 2 cm of render on its outer side only, and its concrete begins at x = 0.
    expect(points.filter(([x]) => x < -1e-3)).toEqual([])
  })

  test('has the teeth of its break line beside its arrow', () => {
    // The arrow is at y = 2. The break line is straight there: its teeth are around a quarter of the width, at 0,25 m from the arrow.
    const teeth = plan().filter(([, y]) => y > 1.55 && y < 2.45)
    expect(teeth.length).toBeGreaterThan(3)
    expect(Math.min(...teeth.map(([, y]) => Math.abs(y - 2)))).toBeGreaterThan(0.1)
  })
})

describe('texts are clear of lines', () => {
  test('the cross of a void stops around its name', () => {
    const plan = drawn(planDrawing(whole.project, 'ground'))
    expect(around(textOf(plan, 'Gaine'), strokes(plan.marks, 'far-edge'))).toBeGreaterThan(0.9)
  })

  test('the names of the rooms of a section', () => {
    const { marks } = drawn(sectionDrawing(whole.project, 'AA', whole.shapes))
    const names = marks.filter((mark) => mark.kind === 'text' && mark.ink === 'text')
    expect(textsOf(names)).toEqual(expect.arrayContaining(['Séjour', 'Cuisine', 'Chambre', 'Grenier', 'Cave', 'Atelier', 'Vide sur séjour']))
    const lines = strokes(marks, 'cut', 'edge', 'far-edge', 'opening')
    for (const name of names) expect(around(name, lines), textsOf([name])[0]).toBeGreaterThan(1.4)
  })

  test('a short height beside its chain does not touch the chain of the whole height', async () => {
    // At 1:100, from 2,90 to 3,20 there are 3 mm: the figure stands beside, where the chain from 0,00 to 2,90 ends.
    const project = withSettings({
      ...house(add('levels', { id: 'above', name: 'Acrotère', elevation: given(3.2) }), ...shell('wall')), elevations: { south: { id: 'south', name: 'Façade sud', towards: 90 } },
    })
    const shaper = await createShaper()
    shaper.update(project)
    const view = drawn(elevationDrawing(project, 'south', shaper.all()))
    expect(around(textOf(view, '0,30'), strokes(view.marks, 'dimension'))).toBeGreaterThan(0.9)
  })
})

describe('dimensions and marks are where they are looked for', () => {
  test('a room shows its two sizes', () => {
    const plan = drawn(planDrawing(house(...shell('wall'), slab('ground', box(-0.34, -0.34, 12.34, 6.34), at('zero')), room('hall', 'Hall', [6, 3])), 'rdc'))
    // Inside 12 m by 6 m, outside 2 × 0,34 more, on both sides.
    expect(textsOf(plan.marks, 'dimension').sort()).toEqual(['12,00', '12,68', '12,68', '6,00', '6,68', '6,68'])
  })

  test('the whole size of the roofs goes to the outer edge of a parapet', () => {
    // The outline of the sloped roof ends at x = 10,34. The round wall of the studio goes 0,20 × 8 / 2 = 0,80 m past x = -5,34,
    // with 0,34 m of wall and 0,03 m of coping: -6,51. In all 16,85 m.
    expect(textsOf(drawn(roofPlan(whole.project)).marks, 'dimension')).toContain('16,85')
  })

  test('a post far away does not push the dimensions of a façade away', () => {
    const chainUnder = (...more: Parameters<typeof house>) => {
      const plan = drawn(planDrawing(house(...shell('wall'), ...more), 'rdc'))
      return Math.max(...segmentsOf(plan, 'dimension').flatMap(([a, b]) => (a[1] === b[1] && a[1] < -0.34 && Math.abs(b[0] - a[0]) > 10 ? [a[1]] : [])))
    }
    const post = add('elements', { id: 'far', type: 'pillar', storey: 'rdc', outline: box(30, -9, 30.3, -8.7), base: at('zero'), top: at('high') })
    // 6,5 mm of paper and the 2,5 mm of a figure, or 0,45 m, from the face at -0,34.
    expect(chainUnder()).toBeCloseTo(-0.79, 6)
    expect(chainUnder(post)).toBeCloseTo(-0.79, 6)
  })

  test('sections that end in the outside walls are marked outside the dimensions, and never one on the other', () => {
    const section = (id: string, from: Dot, to: Dot) => add('sections', { id, name: `Coupe ${id}${id}`, from, to })
    const { marks } = drawn(planDrawing(house(...shell('wall'), section('A', [-0.2, 3], [12.2, 3]), section('B', [12.2, 3], [-0.2, 3])), 'rdc'))
    const across = (list: readonly Mark[]) => list.flatMap(ringsOf).flatMap(({ points }) => points.map(([x]) => x))
    const letters = marks.flatMap((mark) => (mark.kind === 'text' && mark.ink === 'mark' ? [mark] : []))
    expect(textsOf(letters).sort()).toEqual(['A', 'A', 'B', 'B'])
    const rest = across(marks.filter(({ ink }) => ink !== 'mark'))
    for (const x of across(marks.filter(({ ink }) => ink === 'mark'))) expect(x < Math.min(...rest) || x > Math.max(...rest)).toBe(true)
    // Letters of 4,2 mm, with the stroke of 9 mm of the other section between them.
    const places = letters.map(({ at: [x] }) => x).sort((a, b) => a - b) as [number, number, number, number]
    expect(Math.min(places[1] - places[0], places[3] - places[2])).toBeGreaterThan(9 + 4.2)
  })
})

test('the line of the ground stops at a stair that is cut', async () => {
  // The ground rises from -0,30 to +1,20, and the stair that starts at 0,00 stands in it.
  const point = (id: string, at: Dot, height: number) => ({ id, kind: 'point' as const, at, height: { above: 'zero' as const, value: given(height) } })
  const project = withSettings({ ...halvesIn(), sections: { B: { id: 'B', name: 'BB', from: [9, -3], to: [9, 12] } } },
    { ground: { ...ground(-0.3), marks: [point('a', [-16, 4], -0.3), point('b', [24, 4], 1.2), point('c', [4, 24], 0.4)] } as never })
  const shaper = await createShaper()
  shaper.update(project)
  const { marks } = drawn(sectionDrawing(project, 'B', shaper.all()))
  const filled = marks.flatMap((mark) => (mark.kind === 'area' && mark.ink === 'cut-fill' ? [mark.rings.flatMap((ring) => ring.map((to, i): Segment => [ring.at(i - 1)!, to]))] : []))
  expect(filled.length).toBeGreaterThan(0)
  const isInside = (point: Dot) => filled.some((sides) =>
    sides.filter(([a, b]) => a[1] > point[1] !== b[1] > point[1] && point[0] < a[0] + ((b[0] - a[0]) * (point[1] - a[1])) / (b[1] - a[1])).length % 2 === 1
    && Math.min(...sides.map((side) => distance(point, side))) > 0.3)
  expect(strokes(marks, 'cut').flatMap((one) => pointsAlong(one, 0.5)).filter(isInside)).toEqual([])
})
