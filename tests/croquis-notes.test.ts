import { describe, expect, test } from 'vitest'
import type { CroquisChoices, CroquisNote } from '../src/core/types'
import { createSession } from '../src/project'
import { CROQUIS } from '../src/croquis'
import { croquisCommand, hidden, hungOn, moved, noted, removed, rewritten, withFacts, withHand, withPeople, withServing, withView } from '../src/croquis/choices'
import { sampleVilla } from '../src/samples/villa'
import { after, building, given, set } from './core-sample'
import { croquisOf, textsOf, withChoices } from './croquis-house'

/** The villa is drawn several times. */
const SLOW = 90_000
const house = building(2)
/** Speaks of the window of the ground floor, in the façade to the south. */
const light: CroquisNote = { croquis: 'facades', on: { element: 'window0' }, text: 'La lumière du matin' }
const noteOf = (project: typeof house, id = 'light') => croquisOf(project, 'facades').notes.find((note) => note.id === id)

describe('notes of the architect', () => {
  test('hang on an element, and follow it when it moves', () => {
    const before = withChoices(house, { notes: { light: { ...light, away: [30, 20] } } })
    // One metre further along the wall, and the scale of the drawing does not change.
    const now = after(before, [set('window0', ['position'], given(2))])
    const [a, b] = [noteOf(before)!, noteOf(now)!]
    const scale = b.from[0] - a.from[0]
    expect(scale).toBeGreaterThan(1)
    expect(b.from[1]).toBeCloseTo(a.from[1], 6)
    // The note keeps its distance from the window: 30 mm to the right and 20 mm up.
    for (const { box, from } of [a, b]) {
      expect((box.minX + box.maxX) / 2 - from[0]).toBeCloseTo(30, 6)
      expect((box.minY + box.maxY) / 2 - from[1]).toBeCloseTo(20, 6)
    }
  })

  test('are kept aside when their element is gone, and come back with it', () => {
    const session = createSession(withChoices(house, { notes: { light } }))
    expect(session.run([{ do: 'remove', from: 'elements', id: 'window0' }], { author: 'architect', label: 'Supprimer' }).ok).toBe(true)
    const without = croquisOf(session.project, 'facades')
    expect(textsOf(without)).not.toContain('La lumière du matin')
    expect(without.aside).toEqual([{ id: 'light', kind: 'text', text: 'La lumière du matin', reason: "L'élément dont elle parle n'existe plus." }])
    session.undo()
    expect(textsOf(croquisOf(session.project, 'facades'))).toContain('La lumière du matin')
  })

  test('written with the Pencil keep their shape', () => {
    const strokes = [[[-10, 0, 0.2], [0, 5, 0.9], [10, 0, 0.4]]] as const
    const note = noteOf(withChoices(house, { notes: { light: { croquis: 'facades', on: { element: 'window0' }, away: [0, 30], strokes } } }))!
    expect(note.kind).toBe('strokes')
    // 20 mm wide and 2 × 5 mm high around its middle.
    expect(note.box.maxX - note.box.minX).toBeCloseTo(20, 6)
    expect(note.box.maxY - note.box.minY).toBeCloseTo(10, 6)
  })
})

describe('facts', () => {
  const glass = noteOf(house, 'facades.glass.south')

  test('can be hidden and shown again', () => {
    const choices = hidden({}, glass!.id, true)
    const without = croquisOf(withChoices(house, choices), 'facades')
    expect(without.notes.some(({ id }) => id === glass!.id)).toBe(false)
    expect(without.hidden).toEqual([{ id: glass!.id, text: glass!.text }])
    expect(hidden(choices, glass!.id, false)).toEqual({})
  })

  test('written in other words stay so, and say when the building says something else', () => {
    const choices = rewritten({}, glass!, 'Peu de verre', glass!.text)
    const project = withChoices(house, choices)
    expect(croquisOf(project, 'facades').notes.find(({ id }) => id === glass!.id)).toMatchObject({ text: 'Peu de verre' })
    expect(noteOf(project, glass!.id)).not.toHaveProperty('changed')
    // Twice as wide, on one storey of two: 3.00 × 1.35 + 1.50 × 1.35 = 6.08 m² of 57 m² = 10.7 %.
    const wider = after(project, [set('window0', ['width'], given(3))])
    expect(noteOf(wider, glass!.id)).toMatchObject({ text: 'Peu de verre', changed: 'Verre : 11 % de la façade' })
    // An empty text gives the words of the app back.
    expect(rewritten(choices, glass!, ' ', glass!.text)).toEqual({})
  })
})

test('nothing that is written covers anything else that is written', () => {
  const villa = sampleVilla()
  for (const id of CROQUIS) {
    const own = Object.fromEntries(['Le jardin entre dans le séjour', 'Un seuil couvert', 'La terrasse au soleil du soir'].map((text, i): [string, CroquisNote] =>
      [`n${i}`, { croquis: id, on: { element: ['ground-corner', 'ground-south-2', 'second-south'][i]! }, text }]))
    const { notes } = croquisOf(withChoices(villa, { notes: own }), id)
    notes.forEach((a, i) => notes.slice(i + 1).forEach((b) => {
      const covers = Math.min(a.box.maxX, b.box.maxX) - Math.max(a.box.minX, b.box.minX) > 0.01 && Math.min(a.box.maxY, b.box.maxY) - Math.max(a.box.minY, b.box.minY) > 0.01
      expect(covers, `${id} : « ${a.text} » et « ${b.text} »`).toBe(false)
    }))
  }
}, SLOW)

describe('choices', () => {
  test('are one command, one step to undo, and leave nothing behind', () => {
    const session = createSession(house)
    const run = (choices: CroquisChoices) => session.run([croquisCommand(choices)], { author: 'architect', label: 'Croquis' })
    expect(run(noted(withHand({}, { tool: 'pencil', looseness: 0.8 }), 'light', light)).ok).toBe(true)
    expect(session.project.settings.croquis).toEqual({ hand: { tool: 'pencil', looseness: 0.8 }, notes: { light } })
    session.undo()
    expect(session.project.settings.croquis).toBeUndefined()
    expect(run({}).ok).toBe(true)
    expect(session.project.settings).not.toHaveProperty('croquis')
  })

  test('a croquis that the core does not understand is refused in French', () => {
    const refused = createSession(house).run([croquisCommand({ hand: { looseness: 3 } })], { author: 'architect', label: 'Croquis' })
    expect(refused.ok ? '' : refused.reason).toMatch(/entre 0 et 1/)
  })

  test('each changes one thing', () => {
    const own = noted({}, 'light', light)
    expect(moved(own, { id: 'light', kind: 'text' }, [12.3456, -4]).notes!.light!.away).toEqual([12.35, -4])
    expect(moved(moved(own, { id: 'light', kind: 'text' }, [1, 1]), { id: 'light', kind: 'text' }, null)).toEqual(own)
    expect(moved(moved({}, { id: 'site.print', kind: 'fact' }, [5, 5]), { id: 'site.print', kind: 'fact' }, null)).toEqual({})
    expect(hungOn(own, 'light', 'angle', { element: 'door0' }).notes!.light).toEqual({ croquis: 'angle', on: { element: 'door0' }, text: 'La lumière du matin' })
    expect(removed(own, 'light')).toEqual({})
    // The facts are shown and the people are not, as long as nobody says otherwise.
    expect(withFacts(withFacts({}, false), true)).toEqual({})
    expect(withPeople({}, true)).toEqual({ people: true })
    expect(withPeople(withPeople({}, true), false)).toEqual({})
    expect(withServing(withServing({}, 'bedroom0', true), 'bedroom0', null)).toEqual({})
    expect(withView(withView({}, { towards: 40, eye: 'above' }), { towards: undefined })).toEqual({ eye: 'above' })
  })
})
