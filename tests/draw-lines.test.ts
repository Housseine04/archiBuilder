import { describe, expect, test } from 'vitest'
import type { Command, Project, Settings } from '../src/core/types'
import { elevationDrawing, planDrawing, sectionDrawing, type Drawing } from '../src/draw'
import { FILL } from '../src/draw/cut-marks'
import { createShaper } from '../src/shapes'
import { add, given } from './core-sample'
import { drawn, extent, lengthOf, segmentsOf, withSettings, type Dot } from './draw-reading'
import { at, box, house, path, shell, slab, wall } from './levels-house'

/** Which lines of a building are drawn, and with which pen. */

const shaper = await createShaper()
type Scales = Partial<Settings['scales']>
const viewed = (commands: Command[], scales: Scales, more: Partial<Settings> = {}): Project => ({
  ...withSettings(house(...commands), { ...more, scales: { plan: 50, section: 50, elevation: 50, ...scales } }),
  elevations: { south: { id: 'south', name: 'Façade sud', towards: 90 } },
  sections: { A: { id: 'A', name: 'Coupe AA', from: [-2, 3], to: [14, 3] } },
})
function shapesOf(project: Project) {
  shaper.update(project)
  return shaper.all()
}
function facade(commands: Command[], scale = 50, more: Partial<Settings> = {}): Drawing {
  const project = viewed(commands, { elevation: scale }, more)
  return drawn(elevationDrawing(project, 'south', shapesOf(project)))
}
function section(commands: Command[], from: Dot = [-2, 3]): Drawing {
  const project = viewed(commands, {})
  return drawn(sectionDrawing({ ...project, sections: { A: { id: 'A', name: 'Coupe AA', from, to: [14, from[1]] } } }, 'A', shapesOf(project)))
}

type Segment = [Dot, Dot]
const isUpright = ([[a], [b]]: Segment) => Math.abs(a - b) < 1e-6
const upright = (drawing: Drawing, left: number, right: number, ...inks: Parameters<typeof segmentsOf>[1][]) =>
  segmentsOf(drawing, ...inks).filter((ends) => isUpright(ends) && ends[0][0] > left && ends[0][0] < right)
const level = (drawing: Drawing, height: number, ...inks: Parameters<typeof segmentsOf>[1][]) =>
  segmentsOf(drawing, ...inks).filter(([[, a], [, b]]) => Math.abs(a - height) < 1e-3 && Math.abs(b - height) < 1e-3)

describe('where two walls meet', () => {
  test('a round façade in two walls has no line in its middle', () => {
    // Two half circles of 3 m around (6 ; 3): they meet at (6 ; 0), which is the nearest point of the façade.
    const half = (id: string, from: Dot, to: Dot) => wall(id, from, to, { path: { points: [from, to], bulges: { 0: -1 } } })
    const drawing = facade([half('west', [6, 6], [6, 0]), half('east', [6, 0], [6, 6])])
    expect(upright(drawing, 4, 8, 'edge', 'far-edge')).toEqual([])
    // Its two sides are there: 2,90 m each.
    expect(lengthOf(upright(drawing, 2, 10, 'edge'))).toBeCloseTo(2 * 2.9, 2)
  })

  test('two straight walls that turn a little have one', () => {
    // Each goes back by 0,40 m over 6 m: 3,8°, or 7,6° between them.
    const drawing = facade([wall('west', [0, 0.4], [6, 0]), wall('east', [6, 0], [12, 0.4])])
    expect(lengthOf(upright(drawing, 4, 8, 'edge', 'far-edge'))).toBeCloseTo(2.9, 2)
  })
})

describe('lines too close to be told apart', () => {
  // A wall behind the other one, 5 mm higher: 0,10 mm of paper at 1:50, and 0,25 mm at 1:20.
  const walls = [wall('front', [0, 0], [6, 0]), wall('behind', [0, 4], [6, 4], { top: at('high', 0.005) })]
  const tops = (drawing: Drawing) => [2.9, 2.905].map((height) => lengthOf(level(drawing, height, 'edge', 'far-edge')))

  test('are one line', () => {
    expect(tops(facade(walls, 50)).filter((length) => length > 0)).toEqual([expect.closeTo(6, 2)])
  })

  test('are two lines at a larger scale', () => {
    expect(tops(facade(walls, 20))).toEqual([expect.closeTo(6, 2), expect.closeTo(6, 2)])
  })
})

test('a line keeps its pen when what is behind it goes away little by little', () => {
  // A wall of 6 m that turns by 45° under a slab: its outer face, 0,34 m from its line, begins at (0,24 ; -0,24), and the slab at y = -0,25.
  // So the step behind the edge of the slab grows from 1 cm to 6 m.
  const drawing = facade([wall('oblique', [0, 0], [6, 6], { top: at('high', -0.3) }), slab('deck', box(-0.1, -0.25, 6.4, 6.34), at('high'))])
  const under = (ink: 'edge' | 'far-edge') => lengthOf(level(drawing, 2.6, ink))
  // 6,40 + 0,10 m in one pen.
  expect([under('edge'), under('far-edge')]).toEqual([expect.closeTo(6.5, 2), 0])
})

test('the joint between the two leaves of a door is a thin line', () => {
  const door = add('elements', {
    id: 'door', type: 'opening', storey: 'rdc', wall: 'wall-south', kind: 'door', position: given(4), width: given(2), sill: given(0), height: given(2.1), leaf: { hinge: 'start', side: 'left', double: true },
  })
  const drawing = facade([...shell('wall'), door])
  // The middle of the door is at x = 4 + 2 / 2 = 5.
  expect(lengthOf(upright(drawing, 4.9, 5.1, 'far-edge'))).toBeGreaterThan(1.9)
  expect(upright(drawing, 4.9, 5.1, 'edge')).toEqual([])
})

describe('what a section cuts', () => {
  const layers = [{ name: 'Chape', role: 'finish', thickness: given(0.08) }, { name: 'Béton', role: 'structure', thickness: given(0.2) }]

  test('the screed of a floor stops at the concrete of the wall', () => {
    // The floor is drawn to the outer faces, and the walls go through it from 0,00 to +5,90.
    const drawing = section([
      add('assemblies', { id: 'screeded', name: 'Plancher fini', layers }), ...shell('wall', [0, 12], { top: at('high', 3) }),
      slab('deck', box(-0.34, -0.34, 12.34, 6.34), at('high'), { assembly: 'screeded' }),
    ])
    const screed = drawing.marks.flatMap((mark) => (mark.kind === 'area' && mark.colour === FILL.finish ? mark.rings.flat() : []))
      .map(([x, y]): Dot => [((x - drawing.origin[0]) * 50) / 1000, ((y - drawing.origin[1]) * 50) / 1000])
    const { left, right, bottom, top } = extent(screed)
    expect([bottom, top]).toEqual([expect.closeTo(2.82, 4), expect.closeTo(2.9, 4)])
    expect(right - left).toBeCloseTo(12, 4)
  })

  test('insulation that becomes thinner has one sign all along, from its bottom to its top', () => {
    // A roof 12 m long with its concrete at +2,70: 0,20 m of insulation on it, and 0,06 m from x = 5 to x = 8.
    const roof = (id: string, left: number, right: number, thickness: number) => [
      add('assemblies', { id: `${id}-layers`, name: id, layers: [{ name: 'Isolant', role: 'insulation', thickness: given(thickness) }, layers[1]!] }),
      slab(id, box(left, 0, right, 6), at('high', thickness - 0.2), { assembly: `${id}-layers` }),
    ]
    const sign = segmentsOf(section([...roof('west', 0, 5, 0.2), ...roof('middle', 5, 8, 0.06), ...roof('east', 8, 12, 0.2)]), 'insulation')
    for (const [left, right, top] of [[0, 5, 2.9], [5, 8, 2.76], [8, 12, 2.9]] as const) {
      const here = sign.filter((ends) => ends.every(([x]) => x > left - 1e-3 && x < right + 1e-3))
      expect(extent(here.flat())).toEqual({ left: expect.closeTo(left, 2), right: expect.closeTo(right, 2), bottom: expect.closeTo(2.7, 3), top: expect.closeTo(top, 3) })
    }
    // No place along the roof is crossed by two strokes.
    const inOrder = sign.map(([[a], [b]]) => [Math.min(a, b), Math.max(a, b)] as const).sort((a, b) => a[0] - b[0])
    expect(inOrder.filter(([start], i) => i > 0 && start < inOrder[i - 1]![1] - 1e-3)).toEqual([])
  })

  test('a piece of furniture is not cut: it is there as it is seen from just in front', () => {
    const chair = add('elements', { id: 'chair', type: 'item', storey: 'rdc', model: 'chair', at: [6, 3], rotation: 0 })
    const seen = (y: number) => segmentsOf(section([...shell('wall'), chair], [-2, y]), 'furniture')
    const [through, before] = [seen(3), seen(1.5)]
    expect(before.length).toBeGreaterThan(4)
    const [cut, whole] = [extent(through.flat()), extent(before.flat())]
    for (const side of ['left', 'right', 'bottom', 'top'] as const) expect(cut[side], side).toBeCloseTo(whole[side], 4)
    expect(lengthOf(through)).toBeCloseTo(lengthOf(before), 2)
  })
})

test('a high window is white in the dark wall, which nothing interrupts', () => {
  // The plan is cut at 1,20 m, and the window begins at 1,80 m.
  const high = add('elements', {
    id: 'high-window', type: 'opening', storey: 'rdc', wall: 'wall-south', kind: 'window', position: given(4), width: given(2), sill: given(1.8), height: given(0.6),
  })
  const { marks } = drawn(planDrawing(viewed([...shell('wall'), high], {}), 'rdc'))
  const dashes = marks.flatMap((mark) => (mark.kind === 'line' && mark.ink === 'above' ? [mark] : []))
  expect(dashes.length).toBeGreaterThan(2)
  for (const { colour } of dashes) expect(colour).toBe(FILL.light)
  expect(marks.filter((mark) => mark.kind === 'area' && mark.ink === 'above')).toEqual([])
})

describe('the foot of a wall under the ground', () => {
  // The walls go down to 0,00 and the land is at +0,20: 4 mm of paper at 1:50, and 1 mm at 1:200.
  const buried = (scale: number) => segmentsOf(facade(shell('wall'), scale, { groundLevel: given(0.2) }), 'hidden')

  test('is dashed', () => {
    // 12 + 2 × 0,34 m along the bottom, and 0,20 m on both sides.
    expect(lengthOf(buried(50))).toBeCloseTo(12.68 + 2 * 0.2, 2)
  })

  test('is left out where it would touch the line of the ground', () => {
    expect(buried(200)).toEqual([])
  })
})
