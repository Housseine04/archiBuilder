import { describe, expect, test } from 'vitest'
import type { Assembly, Element, Project, Value } from '../src/core/types'
import { elevationDrawing, pageOf, picturePage, planDrawing, sectionDrawing, type Mark, type Note } from '../src/draw'
import { incompleteVilla, sampleVilla } from '../src/samples/villa'
import { createShaper } from '../src/shapes'
import { drawn, lengthOf, segmentsOf, textsOf, withSettings } from './draw-reading'
import { assembly, known, layer, opening, room, storey, straight, unknown, wall } from './plan-building'

const proposed = (value: number): Value => ({ status: 'proposed', value, origin: { kind: 'measured', sheet: 's', precision: 0.05 }, certainty: 0.6 })

/** A wall of 45 m with a window of 1 m every 1.50 m. */
const street = (windows: (i: number) => Partial<Element>, more: { assemblies: Assembly[]; walls: Element[] } = { assemblies: [], walls: [] }): Project => {
  const project = withSettings(storey([assembly('plain', 0.2), ...more.assemblies], [
    { ...wall('street', straight([0, 0], [45, 0]), 'plain'), name: 'Rue', top: { level: 'level', offset: known(2.5) } },
    ...Array.from({ length: 30 }, (_, i) => ({ ...opening(`w${i}`, 'street', known(0.25 + 1.5 * i), known(1)), name: `F${i + 1}`, ...windows(i) }) as Element),
    ...more.walls,
  ]), { scales: { plan: 200, section: 50, elevation: 100 } })
  return { ...project, levels: { level: { id: 'level', name: 'RDC', elevation: known(0) } } }
}
const planOf = (project: Project) => drawn(planDrawing(project, 'ground'))
const shown = (project: Project): Project => ({ ...project, settings: { ...project.settings, style: { ...project.settings.style, presentation: true } } })

const counted = (notes: readonly Note[] | undefined, about: Note['about']) => (notes ?? []).filter((note) => note.about === about).reduce((total, { count }) => total + count, 0)

describe('a page with many open questions', () => {
  // 20 windows without a position, and 10 walls that each have their own composition without a thickness.
  const names = Array.from({ length: 10 }, (_, i) => `mur${i + 1}`)
  const project = street((i) => (i < 20 ? { position: unknown } : {}), {
    assemblies: names.map((name) => assembly(name, layer('structure', unknown))),
    walls: names.map((name, i) => wall(name, straight([i * 4, 3], [i * 4 + 3, 3]), name)),
  })
  const plan = planOf(project)

  test('has one line for each kind, and their counts add up to the number of questions', () => {
    expect(plan.printed!.filter(({ about }) => about === 'open')).toEqual([
      { text: 'Position à donner : la fenêtre « F1 », la fenêtre « F2 », la fenêtre « F3 », la fenêtre « F4 » et 16 autres.', about: 'open', count: 20 },
      { text: 'Épaisseur à donner : la composition « mur1 », la composition « mur2 », la composition « mur3 », la composition « mur4 » et 6 autres.', about: 'open', count: 10 },
    ])
  })

  test('the drawing still carries every question in full, for the application', () => {
    expect(plan.notes.filter((text) => text.endsWith('?'))).toHaveLength(30)
  })

  test('the sheet says how many there are, and how many parts are left out', () => {
    expect(textsOf(drawn(pageOf(project, plan)).marks, 'incomplete')).toContain('À compléter : 30 points')
    expect(counted(plan.printed, 'left-out')).toBe(20)
  })
})

test('a few questions are written in full, one by one', () => {
  const plan = planOf(street((i) => (i < 3 ? { position: unknown } : {})))
  const open = plan.printed!.filter(({ about }) => about === 'open')
  expect(open.map(({ count }) => count)).toEqual([1, 1, 1])
  expect(open.map(({ text }) => text).sort()).toEqual(plan.notes.filter((text) => text.endsWith('?')).sort())
})

describe('proposed values', () => {
  const project = street((i) => (i < 20 ? { sill: proposed(0.9), height: proposed(1.2) } : {}))
  const plan = planOf(project)

  test('have a quiet sign, not the one of what is missing', () => {
    expect(segmentsOf(plan, 'incomplete')).toEqual([])
    // The outline of 20 windows through the wall: 20 × 2 × (1.00 + 0.20) m.
    expect(lengthOf(segmentsOf(plan, 'proposed'))).toBeCloseTo(48, 4)
  })

  test('are counted in one line, without the heading of what is to be completed', () => {
    const page = drawn(pageOf(project, plan)).marks
    expect(textsOf(page, 'incomplete')).toEqual([])
    expect(textsOf(page, 'proposed').join(' ')).toBe('40 valeurs à confirmer, en brun sur le dessin.')
  })

  test('are named while there are few', () => {
    expect(planOf(street((i) => (i === 3 ? { sill: proposed(0.9) } : {}))).printed).toEqual([
      { text: '1 valeur à confirmer, en brun sur le dessin : la fenêtre « F4 ».', about: 'proposed', count: 1 },
    ])
  })

  test('a value that several parts use is one value to confirm', () => {
    const project = withSettings(storey([assembly('plain', layer('structure', { global: 'thick' }))], [
      wall('a', straight([0, 0], [5, 0]), 'plain'), wall('b', straight([5, 0], [5, 5]), 'plain'),
    ], { globals: { thick: { id: 'thick', name: 'Mur', unit: 'm', value: proposed(0.2) } } }))
    expect(counted(planOf(project).printed, 'proposed')).toBe(1)
  })
})

describe('the version to be shown', () => {
  const sign = (marks: readonly Mark[]) => marks.filter(({ ink }) => ink === 'incomplete' || ink === 'proposed')

  test('has no sign on the plan, and one honest line beside it', () => {
    const project = street((i) => (i < 2 ? { position: unknown } : i < 12 ? { sill: proposed(0.9) } : {}))
    const plan = planOf(shown(project))
    expect(sign(planOf(project).marks)).not.toEqual([])
    expect(sign(plan.marks)).toEqual([])
    const { marks } = drawn(pageOf(shown(project), plan))
    expect(sign(marks)).toEqual([])
    expect(textsOf(marks, 'dimension').join(' ')).toContain('Version de présentation : 2 points à compléter et 10 valeurs à confirmer. 2 parties ne sont pas dessinées.')
  })

  test('a room whose surface is not known has its name alone', () => {
    const open = withSettings(storey([assembly('plain', 0.2)], [{ ...room('hall', [2, 2]), name: 'Hall' } as Element, wall('w', straight([0, 0], [5, 0]), 'plain')]))
    expect(textsOf(planOf(open).marks)).toContain('surface à compléter')
    const texts = textsOf(planOf(shown(open)).marks)
    expect(texts).toContain('Hall')
    expect(texts).not.toContain('surface à compléter')
  })

  test('says nothing when nothing is open', () => {
    const project = shown(street(() => ({})))
    expect(textsOf(drawn(pageOf(project, planOf(project))).marks).join(' ')).not.toContain('Version de présentation')
  })

  test('no section, façade or plan of an unfinished villa shows a sign', { timeout: 60_000 }, async () => {
    const villa = incompleteVilla()
    const project = shown(villa)
    const shaper = await createShaper()
    shaper.update(villa)
    const shapes = shaper.all()
    const makers = [
      ...Object.keys(villa.storeys).map((id) => (one: Project) => planDrawing(one, id)),
      ...Object.keys(villa.sections).map((id) => (one: Project) => sectionDrawing(one, id, shapes)),
      ...Object.keys(villa.elevations).map((id) => (one: Project) => elevationDrawing(one, id, shapes)),
    ]
    for (const make of makers) {
      const [usual, plain] = [drawn(make(villa)), drawn(make(project))]
      expect(sign(plain.marks), plain.title).toEqual([])
      // What is open is the same: only its sign is left out.
      expect(plain.notes).toEqual(usual.notes)
      expect(textsOf(drawn(pageOf(project, plain)).marks).filter((text) => text.startsWith('Version de présentation'))).toHaveLength(1)
    }
  })

  test('a 3D view says it too', () => {
    const villa = sampleVilla()
    const level = Object.values(villa.levels)[0]!
    const project = shown({ ...villa, levels: { ...villa.levels, [level.id]: { ...level, elevation: proposed(0) } } })
    const page = picturePage(project, { title: 'Vue', notes: [], jpeg: new Uint8Array(), width: 394, height: 200 })!
    expect(textsOf(page.marks).join(' ')).toContain('Version de présentation : 1 valeur à confirmer.')
  })
})
