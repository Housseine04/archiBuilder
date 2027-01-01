import { describe, expect, test } from 'vitest'
import type { Command, Project } from '../src/core'
import { elevationDrawing, planDrawing, sectionDrawing } from '../src/draw'
import { createShaper } from '../src/shapes'
import { add, given } from './core-sample'
import { drawn, extent, lengthOf, segmentsOf, withSettings, type Dot } from './draw-reading'
import { at, box, element, opening, path, project, wall } from './shapes-building'

const LINE = path([0, 0], [5, 0])
const plan = (...commands: Command[]) => drawn(planDrawing(withSettings(project(...commands)), 'ground'))

/** Cut across the walls at x = 2.00 m, and seen from the south. */
const views = {
  sections: { a: { id: 'a', name: 'Coupe A', from: [2, -3], to: [2, 3] } },
  elevations: { south: { id: 'south', name: 'Façade sud', towards: 90 } },
} satisfies Pick<Project, 'sections' | 'elevations'>

async function seen(...commands: Command[]) {
  const house = { ...withSettings(project(...commands)), ...views }
  const shaper = await createShaper()
  shaper.update(house)
  return { section: drawn(sectionDrawing(house, 'a', shaper.all())), south: drawn(elevationDrawing(house, 'south', shaper.all())) }
}

const isLevel = ([[, a], [, b]]: readonly [Dot, Dot]) => Math.abs(a - b) < 1e-6
const isUpright = ([[a], [b]]: readonly [Dot, Dot]) => Math.abs(a - b) < 1e-6
/** The places across the drawing where a line goes straight up, each once, to the millimetre. */
const uprightsIn = (segments: readonly [Dot, Dot][]) => [...new Set(segments.filter(isUpright).map(([[x]]) => Math.round(x * 1000) / 1000 + 0))].sort((a, b) => a - b)

describe('an opening in plan', () => {
  const window = (own: Record<string, unknown>) => opening('f', 'w', 'window', [1, 1.5, 0.9, 1.2], own)

  test('splayed jambs are cut in the wall, and the faces show both widths', () => {
    const sheet = plan(wall('w', LINE, { line: 'right' }), window({ jambs: { start: given(135), end: given(45) } }))
    // At 45° over 0.20 m: each jamb is 0.20 × √2 m long. The wall is 5.00 − 1.50 m long on its right face and 5.00 − 1.90 m on its left.
    expect(lengthOf(segmentsOf(sheet, 'cut'))).toBeCloseTo(3.5 + 3.1 + 2 * 0.2 + 2 * 0.2 * Math.SQRT2, 5)
    expect(lengthOf(segmentsOf(sheet, 'far-edge').filter(isLevel))).toBeCloseTo(1.5 + 1.9, 5)
  })

  test('the dimensions outside are those of the outside face', () => {
    const sheet = plan(wall('w', LINE, { external: true }), window({ jambs: { start: given(135), end: given(45) } }))
    // The splay at 45° goes 0.10 m further on each side at the face to the left, and 0.10 m less at the one to the right.
    const figures = sheet.marks.flatMap((mark) => (mark.kind === 'text' ? [mark.text] : []))
    expect(figures).toEqual(expect.arrayContaining(['1,70', '1,30']))
    expect(figures).not.toContain('1,50')
  })

  test('uprights are where they were placed', () => {
    const sheet = plan(wall('w', LINE), opening('f', 'w', 'window', [1, 3, 0.9, 1.2], { mullions: [given(1)] }))
    // A frame of 0.05 m at both jambs, and around the middle of the upright, at 1.00 + 1.00 m.
    expect(uprightsIn(segmentsOf(sheet, 'opening'))).toEqual([1, 1.05, 1.975, 2.025, 3.95, 4])
  })

  test('the leaf of a door is as wide as its panel, and the glass goes on beside it', () => {
    const sheet = plan(wall('w', LINE, { external: true }), opening('d', 'w', 'door', [1, 1.5, 0, 2.1], { leaf: { hinge: 'start', side: 'left' }, mullions: [given(0.9)] }))
    // 0.90 m at 1:50 is 18 mm.
    expect(sheet.marks.flatMap((mark) => (mark.kind === 'arc' ? [mark.radius] : []))).toEqual([expect.closeTo(18, 4)])
    const glass = segmentsOf(sheet, 'opening').filter((one) => isLevel(one) && Math.abs(one[0][1]) < 1e-6)
    expect(glass).toEqual([[[expect.closeTo(1.9, 5), expect.closeTo(0, 5)], [expect.closeTo(2.5, 5), expect.closeTo(0, 5)]]])
  })

  test('a sill is seen in front of the wall', () => {
    const sheet = plan(wall('w', LINE), window({ ledge: { side: 'right', out: given(0.04), thickness: given(0.05), beside: given(0.03) } }))
    const { left, right, bottom } = extent(segmentsOf(sheet, 'far-edge').flat())
    expect([left, right, bottom]).toEqual([expect.closeTo(0.97, 5), expect.closeTo(2.53, 5), expect.closeTo(-0.14, 5)])
  })

  test('a window whose head follows a level is dashed when it is under the plane', () => {
    const sheet = plan(wall('w', LINE), window({ sillAt: at('floor', 0.2), headAt: at('above', -2) }))
    // From 0.20 to 1.00 m, under a plane at 1.20 m.
    const { left, right } = extent(segmentsOf(sheet, 'hidden').flat())
    expect([left, right]).toEqual([expect.closeTo(1, 5), expect.closeTo(2.5, 5)])
  })
})

/** 0.45 m of façade up to 0.90 m, then 0.20 m of concrete along the outside face, and a cap of 0.05 m. */
const parapet = (top: number) => wall('w', LINE, {
  assembly: 'facade', line: 'left', external: true, top: at('floor', top),
  upper: { from: at('floor', 0.9), assembly: 'plain', flush: 'right' },
  cap: { thickness: given(0.05), left: given(0.02), right: given(0.03), finish: 'steel' },
})

describe('a parapet with a thinner top and a cap', () => {
  /** Where the edges that go along the wall are. */
  const edgesOf = (sheet: ReturnType<typeof plan>) => segmentsOf(sheet, 'edge').filter((one) => isLevel(one) && Math.abs(one[0][0] - one[1][0]) > 4)
    .map(([[, y]]) => Math.round(y * 1000) / 1000 + 0).sort((a, b) => a - b)

  test('from above, one sees its cap, and what goes past it inside', () => {
    // The cap is from 0.23 to 0.48 m outside the path, which is the inside face of the wall.
    expect(edgesOf(plan(parapet(1.1)))).toEqual([-0.48, -0.23, 0])
  })

  test('the plan cuts its thinner part, and shows the wider one under it', () => {
    const sheet = plan(parapet(1.5))
    const cut = extent(segmentsOf(sheet, 'cut').flat())
    expect([cut.bottom, cut.top]).toEqual([expect.closeTo(-0.45, 5), expect.closeTo(-0.25, 5)])
    // Around what is cut, and the inside face of the façade under it.
    expect(edgesOf(sheet)).toEqual([-0.45, -0.25, 0])
  })

  test('the section cuts the three parts', async () => {
    const { section } = await seen(parapet(1.5))
    const structure = segmentsOf(section, 'cut').filter(isLevel).map(([[, height]]) => Math.round(height * 1000) / 1000 + 0)
    // The blocks of the façade up to 0.90 m, and the concrete up to 1.50 − 0.05 m.
    expect([...new Set(structure)].sort((a, b) => a - b)).toEqual([0, 0.9, 1.45])
    // The cap on top of them, 0.02 + 0.20 + 0.03 m wide.
    const { left, right, top } = extent(segmentsOf(section, 'far-edge').flat().filter(([, height]) => height > 1.4501))
    expect([right - left, top]).toEqual([expect.closeTo(0.25, 5), expect.closeTo(1.5, 5)])
  })
})

describe('the edge of a floor', () => {
  const house = (edge?: string) => [
    wall('w', path([0, 0], [4, 0]), { line: 'left', finish: 'brick', external: true, top: at('above', -0.2) }),
    element('slab', 's', { outline: box(0, -0.2, 4, 3), holes: [], assembly: 'deck', top: at('above'), ...(edge && { edge }) }),
  ]
  /** The level lines of the façade between its bottom and its top, that go from one end to the other. */
  const linesOf = (south: Parameters<typeof segmentsOf>[0]) => {
    const all = segmentsOf(south, 'edge', 'far-edge', 'silhouette' as 'edge').filter((one) => isLevel(one) && one[0][1] > 0.01 && one[0][1] < 2.99)
    return [...new Set(all.map(([[, height]]) => Math.round(height * 1000) / 1000))].sort((a, b) => a - b)
  }

  test('with the finish of the façade, it goes on with it: no line between them', async () => {
    // Without a finish, the two layers of the floor are seen: from 2.80 to 2.98 m and from 2.98 to 3.00 m.
    expect(linesOf((await seen(...house())).south)).toEqual([2.8, 2.98])
    expect(linesOf((await seen(...house('brick'))).south)).toEqual([])
  })

  test('the section shows the layers, as without it', async () => {
    const [plain, finished] = [await seen(...house()), await seen(...house('brick'))]
    const lines = ({ section }: typeof plain) => lengthOf(segmentsOf(section, 'cut', 'far-edge', 'edge'))
    expect(lines(finished)).toBeCloseTo(lines(plain), 3)
  })
})

test('a layer that is not known has a sign of its own where it is cut', () => {
  const layers = [{ name: 'Bloc', role: 'structure', thickness: given(0.2) }, { name: 'Couche inconnue', role: 'unknown', thickness: given(0.1) }]
  const sheet = plan(add('assemblies', { id: 'odd', name: 'Mur ancien', layers }), wall('w', LINE, { assembly: 'odd', line: 'left' }))
  const [odd] = sheet.marks.flatMap((mark) => (mark.kind === 'area' && mark.ink === 'incomplete' ? [mark.rings[0]!] : []))
  const { bottom, top } = extent(odd!)
  // 0.10 m at 1:50 is 2 mm.
  expect(top - bottom).toBeCloseTo(2, 5)
})
