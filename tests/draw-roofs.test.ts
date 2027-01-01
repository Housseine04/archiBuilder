import { describe, expect, test } from 'vitest'
import type { Command, Project } from '../src/core'
import { elevationDrawing, planDrawing, roofPlan, sectionDrawing } from '../src/draw'
import type { Drawing, Ink } from '../src/draw/types'
import { boxOf } from '../src/draw/paper'
import { createShaper } from '../src/shapes'
import { add, after, given } from './core-sample'
import { drawn, extent, lengthOf, segmentsOf, textsOf } from './draw-reading'
import { inFrom, OUTLINE, pitched, roofed, unknown } from './roofed-house'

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

  test('a gable that is curved ends where the roof is cut as a straight one does, with no line along its face further out', () => {
    // 6.00 m from end to end, with its middle 1.00 m further out: 1 / 3.
    const bulges = { 3: -1 / 3 }
    const house = roofed([
      { do: 'set', in: 'elements', id: 'attic-3', field: ['path'], to: { points: [OUTLINE[3]!, OUTLINE[0]!], bulges: { 0: bulges[3] } } },
      pitched({ outline: { points: OUTLINE, bulges } }),
    ])
    const { left, bottom, top } = extent(segmentsOf(attic(house), 'cut').flat())
    expect(left).toBeCloseTo(-1, 2)
    expect([bottom, 6 - top]).toEqual([expect.closeTo(outside + 0.05 * Math.SQRT2, 3), expect.closeTo(outside + 0.05 * Math.SQRT2, 3)])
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

  test('writes this height in a gap of its line when the break of a mansard is right beside it, so that no line goes through it', () => {
    // At 70° from 4.00 m, the underside is 0.20 / cos 70° = 0.585 m lower. It is 1.80 m over the floor at (1.80 + 0.585 − 1.00) / tan 70° = 0.504 m
    // from the eaves, and the roof breaks at 2.00 / tan 70° = 0.728 m. The two lines are 2.2 mm apart at 1:100, for letters 1.5 mm high and the space around them.
    const steep = { upper: { height: given(2), slope: given(25) } }
    const house = roofed([pitched({ slopes: { 0: given(70), 2: given(70) }, sides: { 0: steep, 2: steep } })])
    for (const plan of [100, 200]) {
      const drawing = attic({ ...house, settings: { ...house.settings, scales: { ...house.settings.scales, plan } } })
      const lines = segmentsOf(drawing, 'hidden', 'above').map(([from, to]) => [from, to].map(([x, y]) => [x * (1000 / plan) + drawing.origin[0], y * (1000 / plan) + drawing.origin[1]]))
      const names = drawing.marks.filter((mark) => mark.kind === 'text' && mark.text === 'h = 1,80 m').map((mark) => boxOf([mark]))
      expect(names).toHaveLength(2)
      for (const { minX, minY, maxX, maxY } of names) {
        const middle = (minY + maxY) / 2
        expect(lines.filter(([a, b]) => a![1]! > minY && a![1]! < maxY && Math.min(a![0]!, b![0]!) < maxX && Math.max(a![0]!, b![0]!) > minX), `1:${plan}`).toEqual([])
        // Its own line goes on at both ends of it.
        expect(Math.min(...[0.504, 6 - 0.504].map((y) => Math.abs(y * (1000 / plan) + drawing.origin[1] - middle)))).toBeLessThan(0.3)
      }
    }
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

  test('gives the height of the high edge of a roof with one slope', () => {
    // 4.00 + 6.00 × tan 45° = 10.00.
    expect(textsOf(drawn(roofPlan(roofed([pitched({ slopes: { 0: given(45) } })]))).marks, 'level').sort()).toEqual(['+10,00', '+4,00', '45°'])
  })

  test('gives both ends of a ridge that is not level, and the top of a roof without a ridge', () => {
    // The north eaves go from y = 8 to y = 6. The ridge is as far from both eaves, c = 10 / √(10² + 2²) = 0.981:
    // y = 8 × c / (1 + c) = 3.96 at the west end, and 6 × c / (1 + c) = 2.97 at the east end, as high above 4.00.
    const askew = pitched({ outline: { points: [[0, 0], [10, 0], [10, 6], [0, 8]] } })
    const plan = drawn(roofPlan(roofed([askew])))
    expect(textsOf(plan.marks, 'level').sort()).toEqual(['+4,00', '+6,97', '+7,96', '45°', '45°'])
    const [west, east] = ['+7,96', '+6,97'].map((text) => plan.marks.find((mark) => mark.kind === 'text' && mark.text === text))
    expect(west!.kind === 'text' && east!.kind === 'text' && west!.at[0] < east!.at[0]).toBe(true)

    // Four slopes over 6.00 m by 6.00 m meet 3.00 m from each edge.
    const pyramid = pitched({ outline: { points: [[0, 0], [6, 0], [6, 6], [0, 6]] }, slopes: { 0: given(45), 1: given(45), 2: given(45), 3: given(45) } })
    expect(textsOf(drawn(roofPlan(roofed([pyramid]))).marks, 'level').sort()).toEqual(['+4,00', '+7,00', '45°', '45°', '45°', '45°'])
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

  test('give the height of the ridge under a chimney, and nothing of a chimney that is behind the one who looks', async () => {
    // The plane is at x = 3. From south to north, one looks west on one section and east on the other. The chimney is at x = 6 to 6.60.
    const chimney = add('elements', { id: 'chimney', type: 'pillar', storey: 'attic', name: 'Cheminée', outline: { points: [[6, 1], [6.6, 1], [6.6, 1.6], [6, 1.6]] }, base: { level: 'attic' }, top: { level: 'attic', offset: given(5) } })
    const project = after(roofed(), [...views, add('sections', { id: 'back', name: 'Coupe BB', from: [3, 7], to: [3, -1] }), chimney])
    const shapes = await shapesOf(project)
    const heightsOf = (drawing: ReturnType<typeof sectionDrawing>) => {
      const { marks } = drawn(drawing)
      return { levels: textsOf(marks, 'level'), names: textsOf(marks, 'dimension').filter((text) => ['Faîte', 'Point haut'].includes(text)), isWhole: textsOf(marks, 'dimension').includes('8,00') }
    }
    // The ridge is at 7.00, and the chimney goes up to 3.00 + 5.00.
    const both = { levels: ['±0,00', '+3,00', '+7,00', '+8,00'], names: ['Faîte', 'Point haut'], isWhole: true }
    const without = { levels: ['±0,00', '+3,00', '+7,00'], names: ['Point haut'], isWhole: false }
    const sections = [sectionDrawing(project, 'across', shapes), sectionDrawing(project, 'back', shapes)].map(heightsOf)
    expect(sections).toEqual(expect.arrayContaining([both, without]))
    expect(heightsOf(elevationDrawing(project, 'gable', shapes))).toEqual(both)
  })

  test('name the roof whose ridge it is when there are several', async () => {
    // Beside the house, an annex 4.00 m wide under the same slopes, with its eaves at 1.50: 1.50 + 2.00 = 3.50 m.
    const annex = add('elements', { id: 'annex', type: 'roof', storey: 'ground', name: 'Annexe', outline: { points: [[11, 0], [15, 0], [15, 4], [11, 4]] }, holes: [], assembly: 'cover', top: { level: 'ground', offset: given(1.5) }, slopes: { 0: given(45), 2: given(45) } })
    const project = after(roofed([pitched(), annex]), [add('elevations', { id: 'long', name: 'Façade sud', towards: 90 })])
    const { marks } = drawn(elevationDrawing(project, 'long', await shapesOf(project)))
    expect(textsOf(marks, 'level')).toEqual(['±0,00', '+3,00', '+3,50', '+7,00'])
    expect(textsOf(marks, 'dimension')).toEqual(expect.arrayContaining(['Faîte · Annexe', 'Point haut']))
  })

  test('have no highest point while a slope is unknown', async () => {
    const project = after(roofed([pitched({ slopes: { 0: given(45), 2: unknown } })]), views)
    const facade = drawn(elevationDrawing(project, 'gable', await shapesOf(project)))
    expect(textsOf(facade.marks)).not.toContain('Point haut')
    expect(facade.notes.join(' ')).toContain('Toit')
  })
})
