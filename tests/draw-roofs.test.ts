import { describe, expect, test } from 'vitest'
import type { Command, Project } from '../src/core'
import { elevationDrawing, planDrawing, roofPlan, sectionDrawing } from '../src/draw'
import type { Drawing, Ink } from '../src/draw/types'
import { createShaper } from '../src/shapes'
import { add, after, given } from './core-sample'
import { drawn, extent, lengthOf, segmentsOf, textsOf } from './draw-reading'
import { inFrom, pitched, roofed, unknown } from './roofed-house'

const attic = (project: Project) => drawn(planDrawing(project, 'attic'))
/** Without the short strokes at the ends of the dimensions. */
const linesOf = (drawing: Drawing, ...inks: Ink[]) => segmentsOf(drawing, ...inks).filter((segment) => lengthOf([segment]) > 0.4)
const levelAt = (y: number) => expect.closeTo(y, 4)

describe('the plan of an attic, cut at 1.20 m', () => {
  // The plane cuts the underside of the roof where it is 1.20 m over the floor, and its top where it is 1.20 m too: 0.20 m from the eaves.
  const [inside, outside] = [inFrom(1.2), 0.2]

  test('shows the room as far as the roof is cut, then the roof seen from above', () => {
    const plan = attic(roofed())
    const heights = new Set(segmentsOf(plan, 'cut').filter(([a, b]) => Math.abs(a[1] - b[1]) < 1e-6).map(([a]) => Math.round(a[1] * 1e3) / 1e3))
    expect([...heights]).toEqual(expect.arrayContaining([inside, 6 - inside].map((y) => Math.round(y * 1e3) / 1e3)))
    expect(extent(segmentsOf(plan, 'cut').flat())).toMatchObject({ bottom: expect.closeTo(outside + 0.05 * Math.SQRT2, 3) })
    // The eaves are 10.00 m long, on both sides.
    expect(segmentsOf(plan, 'edge').filter(([a, b]) => a[1] === b[1] && (Math.abs(a[1]) < 1e-6 || Math.abs(a[1] - 6) < 1e-6)).length).toBeGreaterThanOrEqual(2)
  })

  test('shows the ridge above the plane, and where the ceiling is as high as the architect says', () => {
    const plan = attic(roofed())
    expect(segmentsOf(plan, 'above').filter(([a, b]) => Math.abs(a[1] - 3) < 1e-4 && Math.abs(b[1] - 3) < 1e-4).length).toBeGreaterThan(0)
    const limits = segmentsOf(plan, 'hidden').filter(([a, b]) => Math.abs(a[1] - b[1]) < 1e-6)
    expect(limits.map(([a]) => a[1]).sort((a, b) => a - b)).toEqual([levelAt(inFrom(1.8)), levelAt(6 - inFrom(1.8))])
    expect(lengthOf(limits)).toBeCloseTo(2 * 9.6, 4)
    expect(textsOf(plan.marks).filter((text) => text === 'h = 1,80 m')).toHaveLength(2)
    // 9.60 × (6.00 - 2 × 1.083) = 36.81 m².
    expect(textsOf(plan.marks)).toContain('36,81 m²')
  })

  test('has no line for a height that nobody gave, and leaves the area open', () => {
    const plan = attic(roofed([pitched()], { headroom: unknown }))
    expect(textsOf(plan.marks).filter((text) => text.startsWith('h = ') || text.endsWith('m²'))).toEqual([])
  })

  test('shows a roof whose slope is unknown as incomplete, and says what is missing', () => {
    const plan = attic(roofed([pitched({ slopes: { 0: given(45), 2: unknown } })]))
    expect(lengthOf(segmentsOf(plan, 'incomplete'))).toBeCloseTo(32, 4)
    expect(plan.notes.join(' ')).toMatch(/toit « Toit »/i)
  })
})

describe('the roof plan', () => {
  test('shows the ridge, the edges, the slopes and the heights', () => {
    const plan = drawn(roofPlan(roofed([pitched({ sides: { 0: { overhang: given(0.5) }, 2: { overhang: given(0.5) } } })])))
    // At 45°, 0.50 m further out is 0.50 m lower.
    expect(textsOf(plan.marks, 'level').sort()).toEqual(['+3,50', '+7,00', '45°', '45°'])
    expect(extent(linesOf(plan, 'edge').flat())).toEqual({ left: levelAt(0), right: levelAt(10), bottom: levelAt(-0.5), top: levelAt(6.5) })
    expect(lengthOf(segmentsOf(plan, 'edge').filter(([a, b]) => Math.abs(a[1] - 3) < 1e-4 && Math.abs(b[1] - 3) < 1e-4))).toBeCloseTo(10, 4)
    expect(textsOf(plan.marks, 'dimension')).toEqual(expect.arrayContaining(['7,00', '10,00']))
  })

  test('shows what goes up through the roof, and hides what is lower', () => {
    const chimney = add('elements', { id: 'chimney', type: 'pillar', storey: 'attic', name: 'Cheminée', outline: { points: [[4, 1], [4.6, 1], [4.6, 1.6], [4, 1.6]] }, base: { level: 'attic' }, top: { level: 'attic', offset: given(5) } })
    const small = add('elements', { id: 'post', type: 'pillar', storey: 'attic', name: 'Poteau', outline: { points: [[7, 1], [7.3, 1], [7.3, 1.3], [7, 1.3]] }, base: { level: 'attic' }, top: { level: 'attic', offset: given(4) } })
    const plan = drawn(roofPlan(roofed([pitched(), chimney, small])))
    const near = (x: number) => segmentsOf(plan, 'edge').filter(([a, b]) => [a, b].every((dot) => dot[0] > x - 0.1 && dot[0] < x + 0.7 && dot[1] > 0.9 && dot[1] < 1.7))
    // Four sides of 0.60 m.
    expect(lengthOf(near(4))).toBeCloseTo(2.4, 4)
    expect(near(7)).toEqual([])
  })

  test('is only made for a building with a sloped roof, and asks for its scale', () => {
    expect(roofPlan(roofed([pitched({ slopes: {} })]))).toMatchObject({ missing: ["Le bâtiment n'a pas de toit en pente."] })
    expect(roofPlan(roofed([pitched()], { scales: { plan: null, section: 50, elevation: 100 } }))).toMatchObject({ missing: ["Choisissez l'échelle des plans."] })
  })
})

describe('the sections and the façades of a sloped roof', () => {
  const views: Command[] = [
    add('sections', { id: 'across', name: 'Coupe AA', from: [3, -1], to: [3, 7] }),
    add('elevations', { id: 'gable', name: 'Façade ouest', towards: 0 }),
  ]
  const shapesOf = async (project: Project) => {
    const shaper = await createShaper()
    shaper.update(project)
    return shaper.all()
  }

  test('go up to the ridge, and give its height', async () => {
    const project = after(roofed(), views)
    const shapes = await shapesOf(project)
    const section = drawn(sectionDrawing(project, 'across', shapes))
    expect(extent(linesOf(section, 'cut', 'edge').flat()).top).toBeCloseTo(7, 3)
    const facade = drawn(elevationDrawing(project, 'gable', shapes))
    expect(extent(linesOf(facade, 'edge').flat()).top).toBeCloseTo(7, 3)
    for (const { marks } of [section, facade]) expect(textsOf(marks)).toEqual(expect.arrayContaining(['Point haut', '+7,00']))
  })

  test('have no highest point while a slope is unknown', async () => {
    const project = after(roofed([pitched({ slopes: { 0: given(45), 2: unknown } })]), views)
    const facade = drawn(elevationDrawing(project, 'gable', await shapesOf(project)))
    expect(textsOf(facade.marks)).not.toContain('Point haut')
    expect(facade.notes.join(' ')).toContain('Toit')
  })
})
