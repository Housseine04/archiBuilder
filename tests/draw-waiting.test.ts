import { describe, expect, test } from 'vitest'
import type { Command, Project } from '../src/core/types'
import { elevationDrawing, planDrawing, sectionDrawing, type Mark } from '../src/draw'
import { createShaper } from '../src/shapes'
import { add, given } from './core-sample'
import { drawn, extent, segmentsOf, textsOf, withSettings, type Dot } from './draw-reading'
import { assembly, known, opening, straight, storey, unknown, wall } from './plan-building'
import { pitched, roofed } from './roofed-house'

/** A wall of 5.00 m, 0.20 m thick and 2.80 m high, with a window at 1.00 m whose width nobody gave. */
const house = (window: Parameters<typeof opening>[4] = {}): Project => ({
  ...withSettings(storey([assembly('plain', 0.2)], [
    { ...wall('wall', straight([0, 0], [5, 0]), 'plain'), top: { level: 'level', offset: known(2.8) } },
    opening('window', 'wall', known(1), unknown, { name: 'F1', ...window }),
  ])),
  levels: { level: { id: 'level', name: 'RDC', elevation: known(0) } },
  elevations: { south: { id: 'south', name: 'Façade sud', towards: 90 } },
})
const orange = (marks: readonly Mark[]) => textsOf(marks, 'incomplete')

describe('a window of unknown width on a plan', () => {
  test('a mark crosses the wall where it starts, with its name', () => {
    const plan = drawn(planDrawing(house(), 'ground'))
    const marks = segmentsOf(plan, 'incomplete').filter(([[x], [other]]) => Math.abs(x - 1) < 1e-6 && Math.abs(other - 1) < 1e-6)
    expect(marks).toHaveLength(1)
    // From one face to the other, 0.20 m, and 1.6 mm further on both sides: 0.20 + 2 × 1.6 × 50 / 1000 = 0.36 m.
    expect(Math.abs(marks[0]![0][1] - marks[0]![1][1])).toBeCloseTo(0.36, 6)
    expect(orange(plan.marks)).toContain('F1')
  })

  test('the dimensions stop at it: 1,00 is known, the rest of the wall is not, and the whole is', () => {
    const plan = drawn(planDrawing(house(), 'ground'))
    expect(textsOf(plan.marks, 'dimension')).toEqual(expect.arrayContaining(['1,00', '5,00']))
    // 5.00 − 1.00 = 4.00 m would pass straight across the window.
    expect(textsOf(plan.marks)).not.toContain('4,00')
    expect(orange(plan.marks)).toContain('?')
  })

  test('measured from its far jamb, only what lies beyond that jamb is known', () => {
    const plan = drawn(planDrawing(house({ anchor: 'end' }), 'ground'))
    expect(textsOf(plan.marks, 'dimension')).toContain('4,00')
    expect(textsOf(plan.marks, 'dimension')).not.toContain('1,00')
  })

  test('measured from its middle, neither side is known', () => {
    const figures = textsOf(drawn(planDrawing(house({ anchor: 'middle' }), 'ground')).marks, 'dimension')
    expect(figures).not.toContain('4,00')
    expect(figures).not.toContain('1,00')
    expect(figures).toContain('5,00')
  })

  test('a version to be shown has no such marks', () => {
    const plan = drawn(planDrawing(withSettings(house(), { style: { presentation: true } }), 'ground'))
    expect(orange(plan.marks)).toEqual([])
    expect(segmentsOf(plan, 'incomplete')).toEqual([])
  })
})

test('the sheet says which door it leaves out, and its name stands at its place even while the wall has no thickness', () => {
  const plan = drawn(planDrawing(withSettings(storey([assembly('open', { name: 'x', role: 'structure', thickness: unknown })], [
    wall('wall', straight([0, 0], [5, 0]), 'open'), opening('door', 'wall', known(2), known(0.9), { name: 'P0.8', kind: 'door' }),
  ])), 'ground'))
  expect(plan.notes.join(' ')).toContain('« P0.8 »')
  const [name] = plan.marks.flatMap((mark) => (mark.kind === 'text' && mark.text === 'P0.8' ? [mark] : []))
  // Its middle is at 2.00 + 0.90 / 2 = 2.45 m: the name is less than 1 m from it, 20 mm on paper.
  const [x, y] = name!.at
  expect(Math.hypot((x - plan.origin[0]) / 20 - 2.45, (y - plan.origin[1]) / 20)).toBeLessThan(1)
})

describe('on a façade', async () => {
  const shaper = await createShaper()
  const facade = (project: Project) => {
    shaper.update(project)
    return drawn(elevationDrawing(project, 'south', shaper.all()))
  }

  test('a window of unknown width is a dashed line where it starts, with its name', () => {
    const drawing = facade(house())
    // From its sill at 0.90 m to its head at 0.90 + 1.20 = 2.10 m.
    const upright = segmentsOf(drawing, 'incomplete').filter(([[a], [b]]) => Math.abs(a - 1) < 0.01 && Math.abs(b - a) < 1e-6)
    expect(upright.map(([[, a], [, b]]) => [Math.min(a, b), Math.max(a, b)])).toContainEqual([expect.closeTo(0.9, 6), expect.closeTo(2.1, 6)])
    expect(orange(drawing.marks)).toContain('F1')
  })

  test('a storey without its height is announced above the building, which would look finished', () => {
    const upper = { id: 'upper', name: 'R+1', level: 'upper', order: 1 }
    const project = house({ width: known(1) })
    const two: Project = {
      ...project, storeys: { ...project.storeys, upper }, levels: { ...project.levels, upper: { id: 'upper', name: 'R+1', elevation: known(2.8) } },
      elements: { ...project.elements, top: { ...wall('top', straight([0, 0], [5, 0]), 'plain'), storey: 'upper', base: { level: 'upper' }, top: { level: 'upper', offset: unknown } } },
    }
    expect(orange(facade(two).marks)).toContain('R+1 : 1 mur non dessiné, une valeur manque')
    expect(orange(facade(withSettings(two, { style: { presentation: true } })).marks)).toEqual([])
    const given: Project = { ...two, elements: { ...two.elements, top: { ...two.elements.top!, top: { level: 'upper', offset: known(2.5) } } as Project['elements'][string] } }
    expect(orange(facade(given).marks).join(' ')).not.toContain('non dessiné')
  })
})

test('the lines behind the name of a room stop around it in a section, and the cut walls never do', async () => {
  const { sampleVilla } = await import('../src/samples/villa')
  const villa = sampleVilla()
  const small = withSettings(villa, { ...villa.settings, scales: { plan: 200, section: 200, elevation: 200 } })
  const shaper = await createShaper()
  shaper.update(small)
  const { marks } = drawn(sectionDrawing(small, Object.keys(villa.sections)[0]!, shaper.all()))
  const names = marks.flatMap((mark) => (mark.kind === 'text' && mark.ink === 'text' ? [mark] : []))
  const clear = marks.flatMap((mark) => (mark.kind === 'area' && mark.ink === 'opening' && mark.colour === '#ffffff' ? mark.rings.map(extent) : []))
  expect(names.length).toBeGreaterThan(5)
  for (const { at: [x, y], text } of names) {
    expect(clear.some(({ left, right, bottom, top }) => left < x && right > x && bottom < y && top > y + 1), text).toBe(true)
  }
}, 60_000)

describe('a window of a gable whose sill is not known', () => {
  // A roof at 45° over 10.00 × 6.00 m. In the gable at x = 10, from y = 1.50 to 2.50, its underside is at 3.717 + 1.50 = 5.217 m and at 6.217 m.
  const window: Command = add('elements', { id: 'gable-window', type: 'opening', storey: 'attic', name: 'F9', wall: 'attic-1', kind: 'window', position: given(1.5), width: given(1), sill: unknown, height: given(0.8) })
  const project = { ...roofed([pitched(), window]), elevations: { east: { id: 'east', name: 'Est', towards: 180 }, south: { id: 'south', name: 'Sud', towards: 90 } }, sections: { across: { id: 'across', name: 'Coupe', from: [8, 2], to: [12, 2] } } } as Project
  const shaped = async () => {
    const shaper = await createShaper()
    shaper.update(project)
    return shaper.all()
  }

  test('is dashed up to the underside of the roof, and not above it', async () => {
    const shapes = await shaped()
    const dashed = segmentsOf(drawn(elevationDrawing(project, 'east', shapes)), 'incomplete').flat()
    const underside = ([y]: Dot) => 4 - 0.2 * Math.SQRT2 + Math.min(y, 6 - y)
    expect(Math.max(...dashed.map(([, z]) => z))).toBeCloseTo(6.217, 2)
    for (const spot of dashed) expect(spot[1]).toBeLessThan(underside(spot) + 1e-3)
    // Cut at y = 2.00, where the underside is at 5.717 m.
    expect(Math.max(...segmentsOf(drawn(sectionDrawing(project, 'across', shapes)), 'incomplete').flat().map(([, z]) => z))).toBeCloseTo(5.717, 2)
  })

  test('is not dashed over the roof that is in front of it', async () => {
    // From the south the slope of the roof hides what is behind it, above the eaves at 4.00 m. The line along the end of the roof stays.
    const dashed = segmentsOf(drawn(elevationDrawing(project, 'south', await shaped())), 'incomplete')
    expect(dashed.filter((ends) => ends.some(([x, z]) => z > 4.01 && x < 9.99))).toEqual([])
  })
})
