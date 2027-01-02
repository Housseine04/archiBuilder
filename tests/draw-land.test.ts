import { describe, expect, test } from 'vitest'
import type { Command, Ground, Id, Path, Point, Project, SectionLine, Settings, Value } from '../src/core/types'
import { elevationDrawing, pageOf, sectionDrawing, type Drawing } from '../src/draw'
import { analyse } from '../src/project'
import { createShaper } from '../src/shapes'
import { add, after, set } from './core-sample'
import { drawn, extent, lengthOf, missingOf, segmentsOf, textsOf, withSettings, type Dot } from './draw-reading'
import { above, at, box, build, given, held, levels, open, plot, point, slab, unknown, walls } from './ground-building'

/**
 * 10 m by 8 m, its front on the south: a cellar at −3,00, a ground floor at 0,00 and a first floor at +3,00. Floors of 0,20 m, walls of
 * 0,30 m. Each floor has a door in its south wall, level with the floor. Drawn at 1:50 in the sections, 1:100 in the façades.
 */
const around = box(0, 0, 10, 8)
const door = (id: Id, wall: Id, storey: Id): Command =>
  ({ do: 'add', to: 'elements', entry: { id, type: 'opening', storey, wall, kind: 'door', position: given(4), width: given(1), sill: given(0.2), height: given(2.1) } })
const house = build([
  ...levels,
  { do: 'add', to: 'levels', entry: { id: 'roof', name: 'Toiture', elevation: given(6) } },
  { do: 'add', to: 'storeys', entry: { id: 'first', name: 'Étage', order: 1, level: 'top' } },
  ...walls('c', 'cellar', around, at('below', -0.2), at('zero', -0.2)), slab('cf', 'cellar', around, at('below')),
  ...walls('g', 'ground', around, at('zero', -0.2), at('top', -0.2)), slab('gf', 'ground', around, at('zero')),
  ...walls('f', 'first', around, at('top', -0.2), at('roof')), slab('ff', 'first', around, at('top')), slab('r', 'first', around, at('roof'), 'roof'),
  door('cellar-door', 'c0', 'cellar'), door('entrance', 'g0', 'ground'), door('balcony', 'f0', 'first'),
])
const shaper = await createShaper()
shaper.update(house)
const shapes = shaper.all()

const across: SectionLine = { id: 'across', name: 'Coupe', from: [-2, 4], to: [12, 4] }
/** Through the three doors, from the garden on the north, which is on the left, to the street. Seen towards the east. */
const through: SectionLine = { id: 'through', name: 'Coupe', from: [4.5, 10], to: [4.5, -5] }
const inLand = (more: Partial<Settings>): Project => ({
  ...withSettings(house, more), sections: { across, through },
  elevations: { south: { id: 'south', name: 'Sud', towards: 90 }, north: { id: 'north', name: 'Nord', towards: 270 } },
})
const section = (project: Project, id = 'across') => drawn(sectionDrawing(project, id, shapes))
const facade = (project: Project, id = 'south') => drawn(elevationDrawing(project, id, shapes))

const isAt = (height: number) => ([[, a], [, b]]: [Dot, Dot]) => Math.abs(a - height) < 1e-6 && Math.abs(b - height) < 1e-6
/** Where a drawing has level lines at a height, from the left to the right. */
const linesAt = (drawing: Drawing, height: number, ...inks: Parameters<typeof segmentsOf>[1][]) =>
  segmentsOf(drawing, ...inks).filter(isAt(height)).map(([a, b]) => [Math.min(a[0], b[0]), Math.max(a[0], b[0])] as const).sort((a, b) => a[0] - b[0])

const level = (height: number): Partial<Settings> => ({ groundLevel: given(height) })
/** In front of the cellar door, 5 m by 3 m, 0,10 m lower than its floor, with retaining walls of 0,20 m. */
const yard: Ground['digs'][number] = { id: 'yard', name: 'Cour anglaise', kind: 'well', outline: box(2, -3, 7, 0), bottom: at('below', -0.1), sides: [held(0.2), held(0.2), open, held(0.2)] }

describe('the outside level', () => {
  test('while nobody gives it, the ground is drawn at 0,00 and the drawing says so', () => {
    for (const drawing of [section(inLand({})), facade(inLand({})), section(inLand({ groundLevel: unknown }))]) {
      expect(textsOf(drawing.marks)).toEqual(expect.arrayContaining(['Sol tracé au', 'niveau 0,00']))
      expect(textsOf(drawing.marks)).not.toContain('Sol extérieur')
    }
  })

  test('in a section, the earth stops at the cellar walls and has its level mark', () => {
    const drawing = section(inLand(level(-0.45)))
    const [left, right] = linesAt(drawing, -0.45, 'cut')
    expect(left![1]).toBeCloseTo(0, 6)
    expect(right![0]).toBeCloseTo(10, 6)
    const texts = textsOf(drawing.marks)
    expect(texts).toEqual(expect.arrayContaining(['Sol extérieur', '−0,45']))
    expect(texts).not.toContain('Sol tracé au')
    // −3,00, −0,45, 0,00, +3,00 and +6,00: 2.55, 0.45 and twice 3.00 in the chain, 9.00 in all.
    expect(texts).toEqual(expect.arrayContaining(['2,55', '0,45', '3,00', '9,00']))
  })

  test('a level of the building at the same height is not marked twice', () => {
    expect(textsOf(facade(inLand(level(0))).marks)).toContain('zero · Sol extérieur')
  })

  test('in a façade, what stands in the earth is dashed', () => {
    const drawing = facade(inLand(level(-0.45)))
    const [line] = linesAt(drawing, -0.45, 'cut')
    expect(line![0]).toBeLessThan(-0.9)
    expect(line![1]).toBeGreaterThan(10.9)
    // The cellar goes down to −3,20: 10.00 m along its bottom and 3.20 − 0.45 = 2.75 m on each side.
    expect(lengthOf(segmentsOf(drawing, 'hidden'))).toBeCloseTo(10 + 2 * 2.75, 2)
    expect(extent(segmentsOf(drawing, 'hidden').flat()).bottom).toBeCloseTo(-3.2, 6)
  })

  test('a building that floats above its land still has a ground line', () => {
    const drawing = facade(inLand(level(-4)))
    expect(linesAt(drawing, -4, 'cut')).not.toEqual([])
    expect(segmentsOf(drawing, 'hidden')).toEqual([])
  })

  test('a proposed level counts among the values to confirm', () => {
    const proposed: Value = { status: 'proposed', value: -0.45, origin: { kind: 'measured', sheet: 's', precision: 0.05 }, certainty: 0.6 }
    const drawing = section(inLand({ groundLevel: proposed }))
    expect(drawing.printed).toEqual([{ text: '1 valeur à confirmer, en brun sur le dessin.', about: 'proposed', count: 1 }])
    // Its mark is the only brown one.
    expect(textsOf(drawing.marks, 'proposed')).toEqual(['−0,45'])
  })
})

describe('the height of the entrances', () => {
  const heights = ({ marks }: Drawing) => textsOf(marks).filter((text) => text.startsWith('Seuil'))

  // The threshold of the ground floor is at −0.20 + 0.20 = 0.00. The balcony door is above a floor: nobody comes in there from the ground.
  test('is written under the door, and only on the façade that shows it', () => {
    const project = inLand(level(-0.45))
    expect(heights(facade(project))).toEqual(['Seuil à 0,45 du sol'])
    expect(heights(facade(project, 'north'))).toEqual([])
  })

  // The south wall is an arc of 90° with a radius of 10 / √2 = 7.07 m, 11.11 m long. The middle of the door is at 2.00 m, 3.55 m before the top of the
  // arc: it looks 3.55 / 7.07 rad = 29° to the west of the south, so that the west façade shows it from its side.
  test('is not repeated on the façades that only see the door from its side', () => {
    const bent = after(inLand(level(-0.45)), [
      set('g0', ['path'], { points: [[0, 0], [10, 0]], bulges: { 0: -Math.tan(Math.PI / 8) } }), set('entrance', ['position'], given(1.5)),
      add('elevations', { id: 'west', name: 'Ouest', towards: 0 }), add('elevations', { id: 'east', name: 'Est', towards: 180 }),
    ])
    shaper.update(bent)
    const seen = (id: string) => heights(drawn(elevationDrawing(bent, id, shaper.all())))
    expect(['south', 'north', 'west', 'east'].map(seen)).toEqual([['Seuil à 0,45 du sol'], [], [], []])
  })

  // 0.00 and 0.30: the ground floor is a little sunk, and the balcony door, 2.70 m above the ground, is still not an entrance.
  test('says when the ground is higher', () => {
    expect(heights(facade(inLand(level(0.3))))).toEqual(['Seuil à 0,30 sous le sol'])
  })

  test('nothing is written when one walks in on the level', () => {
    expect(heights(facade(inLand(level(0))))).toEqual([])
  })

  // −3.00 − (−3.10) = 0.10 m for the cellar door.
  test('the door of a cellar is an entrance when a yard leads to it', () => {
    const project = inLand({ ...level(-0.45), ground: plot([], [yard]) })
    expect(heights(facade(project)).sort()).toEqual(['Seuil à 0,10 du sol'])
    expect(heights(section(project, 'through'))).toEqual(['Seuil à 0,10 du sol'])
  })
})

test('without the levels, the land stays and its heights go', () => {
  const project = inLand({ ...level(-0.45), ground: plot([], [yard]), style: { hides: ['levels'] } })
  const drawing = section(project, 'through')
  expect(linesAt(drawing, -3.1, 'cut')).not.toEqual([])
  expect(textsOf(drawing.marks).filter((text) => /^Seuil|^Sol|^[−+±]/.test(text))).toEqual([])
})

describe('a yard in front of the cellar', () => {
  const project = inLand({ ...level(-0.45), ground: plot([], [yard]) })

  test('is open in the section, between the building and its retaining wall', () => {
    const drawing = section(project, 'through')
    // Across the drawing, 1 m towards the street is 1 m to the right: the yard goes from 0 to 3.00, and its wall to 3.20.
    const bottom = extent(linesAt(drawing, -3.1, 'cut').flatMap(([a, b]): Dot[] => [[a, 0], [b, 0]]))
    expect(bottom.left).toBeCloseTo(0, 2)
    expect(bottom.right).toBeCloseTo(3.2, 2)
    expect(textsOf(drawing.marks)).toContain('−3,10')
    // Its end, seen behind the plane: one line at the level of the garden.
    expect(linesAt(drawing, -0.45, 'edge').some(([a, b]) => a < 0.1 && b > 2.7)).toBe(true)
  })

  test('shows the cellar door in the façade, and hides nothing else of it', () => {
    const doorAt = (drawing: Drawing) => segmentsOf(drawing, 'edge', 'far-edge').filter(([a, b]) => Math.min(a[1], b[1]) < -2 && [a, b].every(([x]) => x > 3.9 && x < 5.1))
    expect(doorAt(facade(project))).not.toEqual([])
    expect(linesAt(facade(inLand(level(-0.45))), -3, 'edge', 'far-edge')).toEqual([])
  })
})

describe('land that is not level', () => {
  const line = (id: string, x: number, height: number): Ground['marks'][number] => ({ id, name: id, kind: 'line', path: { points: [[x, -20], [x, 20]] } as Path, height: above(height) })
  // From 0,00 at x = −20 to −1,60 at x = 20: 4 cm for each metre, so z = −0.04 × (x + 20).
  const project = inLand({ ground: plot([line('west', -20, 0), line('east', 20, -1.6)]) })

  test('has its height on both sides of the façade', () => {
    const drawing = facade(project)
    // 5 mm beside the building is 0.50 m at 1:100: −0.04 × 19.5 = −0.78 and −0.04 × 30.5 = −1.22.
    expect(textsOf(drawing.marks)).toEqual(expect.arrayContaining(['−0,78', '−1,22']))
    expect(textsOf(drawing.marks)).not.toContain('Sol extérieur')
    // In front of the door, at x = 4.50: 0.04 × 24.5 = 0.98.
    expect(textsOf(drawing.marks)).toContain('Seuil à 0,98 du sol')
  })

  test('the land as it was before the works is dashed through the building', () => {
    const before = segmentsOf(section(project), 'above').filter(([a, b]) => Math.abs((b[1] - a[1]) / (b[0] - a[0]) + 0.04) < 1e-6)
    const { left, right } = extent(before.flat())
    expect(left).toBeCloseTo(0, 1)
    expect(right).toBeCloseTo(10, 1)
  })

  test('a height that is missing is asked, and the ground stays at 0,00', () => {
    const asked = inLand({ ground: plot([point('coin', [-10, -10] as Point, { above: 'zero', value: unknown })]) })
    const drawing = section(asked)
    expect(textsOf(drawing.marks)).toContain('Sol tracé au')
    expect(drawing.notes.join(' ')).toContain('« coin »')
    // The height of the ground outside holds as long as the marks say nothing.
    expect(textsOf(section({ ...asked, settings: { ...asked.settings, ...level(-0.45) } }).marks)).toContain('Sol extérieur')
  })
})

// The sheet leaves 316 mm, and the building takes 200 mm at 1:50: a yard of 15 m, or 300 mm, cannot be drawn to its end.
test('what is dug far from the building is cut off where the sheet has no room', () => {
  const long = inLand({ ...level(-0.45), ground: plot([], [{ ...yard, outline: box(-15, 1, 0, 7) }]) })
  const drawing = section(long)
  expect(drawing.width).toBeLessThan(316.01)
  expect(missingOf(pageOf(long, drawing))).toEqual([])
})

describe('a door or a window that the land covers', () => {
  const said = (project: Project) => analyse(project).warnings.filter(({ id }) => id.startsWith('underground:')).map(({ text }) => text)

  test('is told, unless a yard is dug in front of it', () => {
    // The cellar door goes from −3,00 up to −3,20 + 0,20 + 2,10 = −0,90.
    const text = "Une porte de l'étage « Sous-sol » est entièrement sous le terrain : son haut est à −0,90 m, et le sol devant elle à −0,15 m."
    expect(said(inLand(level(-0.15)))).toEqual([text])
    expect(said(inLand({ ...level(-0.15), ground: plot([], [yard]) }))).toEqual([])
  })

  test('is measured where it stands on sloping land', () => {
    // From −1,50 in the street at y = −10 to +0,50 in the garden at y = 20. In front of the south wall, at y = −0,10: −1,50 + 2,00 × 9,9 / 30 = −0,84.
    const slope = (street: number): Ground => ({ outline: box(-20, -10, 30, 20), digs: [], marks: [
      { id: 'street', kind: 'line', path: { points: [[-20, -10], [30, -10]] }, height: above(street) }, { id: 'garden', kind: 'line', path: { points: [[-20, 20], [30, 20]] }, height: above(0.5) },
    ] })
    expect(said(inLand({ ground: slope(-1.5) }))).toEqual([expect.stringContaining('le sol devant elle à −0,84 m')])
    // −2,00 + 2,50 × 9,9 / 30 = −1,17: lower than the top of the door.
    expect(said(inLand({ ground: slope(-2) }))).toEqual([])
  })

  test('is not judged while nobody gives the height of the land', () => {
    expect(said(inLand({}))).toEqual([])
  })
})

/** The entrance is at 0,00, the door of the first floor at +3,00. Both are in the south wall, from x = 4 to 5. */
describe('a door that opens high above the land', () => {
  const said = (project: Project) => analyse(project).warnings.filter(({ id }) => id.startsWith('in-the-air:')).map(({ text }) => text)
  const steps = (from: number, to: number): Command =>
    add('elements', { id: 'steps', type: 'stair', storey: 'ground', path: { points: [[4.5, -2], [4.5, -0.4]] }, width: given(1), risers: given(3), from: at('zero', from), to: at('zero', to), thickness: given(0.15) })
  const upstairs = "Une porte de l'étage « Étage » s'ouvre à 3,15 m au-dessus du sol extérieur, sans marches ni plancher devant elle."

  test('is told when neither a floor nor a stair leads to it', () => {
    // The entrance is 0,15 m above the land: one step.
    const low = inLand(level(-0.15))
    expect(said(low)).toEqual([upstairs])
    expect(said(after(low, [slab('deck', 'first', box(3, -1.5, 6, 0), at('top'))]))).toEqual([])
    expect(said(after(low, [steps(-0.15, 3)]))).toEqual([])
    // A floor far below the door does not lead to it.
    expect(said(after(low, [slab('deck', 'first', box(3, -1.5, 6, 0), at('zero'))]))).toEqual([upstairs])
  })

  test('is told of the entrance too, once the land is more than a step below it', () => {
    const high = inLand(level(-0.45))
    const entrance = "Une porte de l'étage « Rez-de-chaussée » s'ouvre à 0,45 m au-dessus du sol extérieur, sans marches ni plancher devant elle."
    expect(said(high)).toEqual([expect.stringContaining('3,45 m'), entrance])
    expect(said(after(high, [steps(-0.45, 0)]))).toEqual([expect.stringContaining('3,45 m')])
    // The door of the cellar is under the land: something else is said of it.
    expect(said(high).join(' ')).not.toContain('Sous-sol')
  })

  test('is measured from the bottom of a yard, and not judged while nobody gives the height of the land', () => {
    // The yard at −3,10 frees the door of the cellar, and lies 3,10 m under the entrance above it.
    expect(said(inLand({ ...level(-0.15), ground: plot([], [yard]) }))).toEqual([upstairs.replace('3,15', '6,10'), expect.stringContaining("« Rez-de-chaussée » s'ouvre à 3,10 m")])
    expect(said(inLand({}))).toEqual([])
  })
})

describe('a terrace drawn over a slab that lies under the land', () => {
  const said = (project: Project) => analyse(project).warnings.filter(({ id }) => id.startsWith('terrace-under:'))
  /** A tank in the garden, in front of the house: its cover is a slab of the ground floor, 0,60 m under level 0,00. */
  const tank = slab('tank', 'ground', box(12, 0, 16, 4), at('zero', -0.6))
  const terrace = (at: Point): Command => add('elements', { id: 't', type: 'room', storey: 'ground', name: 'Terrasse', at, use: 'terrace' })

  test('is told that it takes the height of that slab, and how to give it its own', () => {
    const project = after(inLand(level(-0.1)), [tank, terrace([14, 2])])
    expect(said(project)).toEqual([{
      id: 'terrace-under:t', concerns: ['t', 'tank'],
      text: "La pièce « Terrasse » n'a pas de dalle à elle : elle prend la hauteur d'une dalle de l'étage « Rez-de-chaussée », à 0,50 m sous le terrain. "
        + "Si cette dalle est enterrée, posez le repère de la terrasse à côté d'elle, ou tracez la dalle de la terrasse.",
    }])
    // Both ways out: its own slab over the tank, or its mark beside the tank.
    expect(said(after(project, [slab('deck', 'ground', box(11, -1, 17, 5), at('zero', -0.02))]))).toEqual([])
    expect(said(after(inLand(level(-0.1)), [tank, terrace([14, 6])]))).toEqual([])
  })

  test('is not told of a slab at its own height, nor of one that the land does not cover', () => {
    const own = slab('tank', 'ground', box(12, 0, 16, 4), at('zero', -0.2))
    expect(said(after(inLand(level(-0.1)), [own, terrace([14, 2])]))).toEqual([])
    // The land is 0,80 m under level 0,00: the slab at −0,60 stands out of it. And nothing is said while the land has no height.
    expect(said(after(inLand(level(-0.8)), [tank, terrace([14, 2])]))).toEqual([])
    expect(said(after(inLand({}), [tank, terrace([14, 2])]))).toEqual([])
  })
})
