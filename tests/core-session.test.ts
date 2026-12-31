import { describe, expect, test } from 'vitest'
import { createSession, questions } from '../src/core'
import type { Author, Command, Session } from '../src/core'
import { add, building, given, set, unknown, written } from './core-sample'

function open() {
  const clock = { now: 1000 }
  const session = createSession(building(), () => clock.now)
  const start = session.project
  const run = (author: Author, label: string, ...commands: Command[]) => {
    const result = session.run(commands, { author, label })
    if (!result.ok) throw new Error(result.reason)
    return result
  }
  return { clock, session, start, run }
}

const history = (session: Session) => session.history().map(({ label, author, undone }) => [label, author, undone])
const elementOf = (session: Session, id: string) => session.project.elements[id]
const widen = (width: number) => set('window0', ['width'], written(width))
const newWall = add('elements', {
  id: 'new-wall', type: 'wall', storey: 'S0', path: { points: [[4, 4], [10, 4]] }, line: 'centre', external: false, assembly: 'light',
  base: { level: 'L0' }, top: { level: 'L1' },
})
const newDoor = add('elements', {
  id: 'new-door', type: 'opening', storey: 'S0', wall: 'new-wall', kind: 'door', position: given(1), width: given(0.9), sill: given(0), height: given(2.1),
})

describe('undo and redo', () => {
  test('take back and give back changes of both authors, in order', () => {
    const { session, start, run } = open()
    run('architect', 'Fenêtre', set('window0', ['width'], given(1.7)))
    run('claude', 'Porte', set('door0', ['width'], written(0.8)))
    run('architect', 'Nom', { do: 'rename', name: 'Autre' }, { do: 'remove', from: 'elements', id: 'south1' })
    const end = session.project

    expect(session.undo()?.changed).toContain('solid:south1')
    expect(session.undo()?.changed.sort()).toEqual(['plan:S0', 'section:A', 'section:B', 'solid:partition0', 'tables'])
    expect(session.undo()?.changed.sort()).toEqual(['elevation:south', 'plan:S0', 'section:B', 'solid:south0', 'tables'])
    expect(session.project).toEqual(start)
    expect(session.undo()).toBeNull()

    for (let i = 0; i < 3; i++) expect(session.redo()).not.toBeNull()
    expect(session.project).toEqual(end)
    expect(session.redo()).toBeNull()
  })

  test('the history says who did what, when, and what is undone', () => {
    const { clock, session, run } = open()
    run('architect', 'Fenêtre', set('window0', ['width'], given(1.7)))
    clock.now = 2000
    run('claude', 'Porte', set('door0', ['width'], written(0.8)))
    session.undo()
    expect(session.history()).toMatchObject([
      { label: 'Fenêtre', author: 'architect', at: 1000, undone: false }, { label: 'Porte', author: 'claude', at: 2000, undone: true },
    ])
  })

  test('nothing can be redone after a new change', () => {
    const { session, run } = open()
    run('architect', 'Un', set('window0', ['width'], given(1.7)))
    session.undo()
    run('architect', 'Deux', set('window0', ['width'], given(1.8)))
    expect(session.redo()).toBeNull()
    expect(elementOf(session, 'window0')).toMatchObject({ width: { value: 1.8 } })
  })

  test('a refused or useless change leaves no trace', () => {
    const { session, start } = open()
    expect(session.run([set('window0', ['width'], given(-1))], { author: 'architect', label: 'Faux' })).toMatchObject({ ok: false, index: 0 })
    session.run([set('window0', ['width'], given(1.5))], { author: 'architect', label: 'Pareil' })
    expect(session.history()).toEqual([])
    expect(session.project).toEqual(start)
  })

  test('an answer is undone with the memory that it was given', () => {
    const { session, run } = open()
    const height = (id: string, value: number) => add('dimensions', { id, sheet: 'sheet', value, measures: { kind: 'levels', from: 'L0', to: 'L1' } })
    run('architect', 'Cotes', height('a', 3.05), height('b', 3.2))
    const before = session.project
    run('architect', 'Réponse', { do: 'answer', question: questions(before)[0]?.id ?? '', value: 3.2 })
    expect(session.project.settled).not.toEqual({})
    session.undo()
    expect(session.project).toEqual(before)
  })
})

describe('a request of Claude', () => {
  test('is one step, whatever its number of calls', () => {
    const { session, start, run } = open()
    const id = session.beginRequest('Agrandir les fenêtres')
    for (const i of [0, 1, 2]) run('claude', 'appel', set(`window${i}`, ['width'], written(1.8)))
    session.endRequest(id)
    run('claude', 'Autre demande', set('door0', ['width'], written(0.8)))
    expect(history(session)).toEqual([['Agrandir les fenêtres', 'claude', false], ['Autre demande', 'claude', false]])
    session.undo()
    session.undo()
    expect(session.project).toEqual(start)
  })

  test('does not take in what the architect does meanwhile', () => {
    const { session, run } = open()
    const id = session.beginRequest('Demande')
    run('claude', '', set('window0', ['width'], written(1.8)))
    run('architect', 'Porte', set('door0', ['width'], given(0.8)))
    run('claude', '', set('window1', ['width'], written(1.8)))
    session.endRequest(id)
    expect(history(session)).toEqual([['Porte', 'architect', false], ['Demande', 'claude', false]])
    session.undo()
    expect(elementOf(session, 'window0')).toMatchObject({ width: { value: 1.5 } })
    expect(elementOf(session, 'window1')).toMatchObject({ width: { value: 1.5 } })
    expect(elementOf(session, 'door0')).toMatchObject({ width: { value: 0.8 } })
  })

  test('is cut when the architect changed the same window in between, so that undo stays exact', () => {
    const { session, start, run } = open()
    session.beginRequest('Demande')
    run('claude', '', widen(1.6))
    run('architect', 'Correction', set('window0', ['width'], given(1.7)))
    run('claude', '', widen(1.8))
    for (const value of [1.7, 1.6, 1.5]) {
      session.undo()
      expect(elementOf(session, 'window0')).toMatchObject({ width: { value } })
    }
    expect(session.project).toEqual(start)
  })

  test('ends by itself after ten minutes without a call', () => {
    const { clock, session, run } = open()
    session.beginRequest('Demande')
    run('claude', 'un', set('window0', ['width'], written(1.8)))
    clock.now += 10 * 60 * 1000
    run('claude', 'deux', set('window1', ['width'], written(1.8)))
    clock.now += 10 * 60 * 1000 + 1
    run('claude', 'trois', set('window2', ['width'], written(1.8)))
    expect(history(session)).toEqual([['Demande', 'claude', false], ['trois', 'claude', false]])
  })

  test('leaves no step when it changed nothing', () => {
    const { session } = open()
    session.endRequest(session.beginRequest('Rien'))
    expect(session.history()).toEqual([])
  })
})

describe('cancelling a request in the middle of the history', () => {
  test('takes back only that request', () => {
    const { session, run } = open()
    const id = session.beginRequest('Fenêtres')
    run('claude', '', set('window0', ['width'], written(1.8)), set('window1', ['width'], written(1.8)))
    session.endRequest(id)
    run('architect', 'Porte', set('door0', ['width'], given(0.8)))
    const result = session.cancelRequest(id)
    expect(result).toMatchObject({ ok: true })
    expect(result.ok && result.changed.sort()).toEqual(['elevation:south', 'plan:S0', 'plan:S1', 'section:B', 'solid:south0', 'solid:south1', 'tables'])
    expect(elementOf(session, 'window0')).toMatchObject({ width: given(1.5) })
    expect(elementOf(session, 'door0')).toMatchObject({ width: given(0.8) })
    expect(history(session)).toEqual([['Fenêtres', 'claude', true], ['Porte', 'architect', false]])
    session.redo()
    expect(elementOf(session, 'window0')).toMatchObject({ width: { value: 1.8 } })
  })

  test('is refused with the later steps that changed the same entries, and works once they are undone', () => {
    const { session, start, run } = open()
    const id = session.beginRequest('Fenêtre')
    run('claude', '', widen(1.8))
    session.endRequest(id)
    run('architect', 'Porte', set('door0', ['width'], given(0.8)))
    run('architect', 'Allège', set('window0', ['sill'], given(1)))
    const last = session.history().at(-1)
    expect(session.cancelRequest(id)).toEqual({ ok: false, dependents: [last?.id] })
    expect(elementOf(session, 'window0')).toMatchObject({ width: { value: 1.8 }, sill: { value: 1 } })
    session.undo()
    session.undo()
    expect(session.cancelRequest(id)).toMatchObject({ ok: true })
    expect(session.project).toEqual(start)
  })

  test('is refused when a later door stands in a wall that the request added', () => {
    const { session, run } = open()
    const id = session.beginRequest('Cloison')
    run('claude', '', newWall)
    session.endRequest(id)
    run('architect', 'Porte', newDoor)
    expect(session.cancelRequest(id)).toEqual({ ok: false, dependents: [session.history()[1]?.id] })
  })

  test('is refused when it would bring back something whose composition was removed since', () => {
    const { session, run } = open()
    run('architect', 'Cloison', newWall)
    const id = session.beginRequest('Enlever les cloisons')
    run('claude', '', ...['new-wall', 'partition0', 'partition1', 'partition2'].map((id): Command => ({ do: 'remove', from: 'elements', id })))
    session.endRequest(id)
    run('architect', 'Composition', { do: 'remove', from: 'assemblies', id: 'light' })
    expect(session.cancelRequest(id)).toEqual({ ok: false, dependents: [session.history()[2]?.id] })
  })

  test('is refused when a later width follows a global value that would become negative again', () => {
    const { session, run } = open()
    run('architect', 'Décalage', add('globals', { id: 'g', name: 'Valeur', unit: 'm', value: given(-0.5) }))
    const id = session.beginRequest('Valeur')
    run('claude', '', set('g', ['value'], written(0.9), 'globals'))
    session.endRequest(id)
    run('architect', 'Porte', set('door0', ['width'], { global: 'g' }))
    expect(session.cancelRequest(id)).toEqual({ ok: false, dependents: [session.history()[2]?.id] })
  })

  test('undoing afterwards takes back the steps that cannot stand without it as well', () => {
    const session = createSession(building(1))
    const run = (label: string, ...commands: Command[]) => expect(session.run(commands, { author: 'architect', label })).toMatchObject({ ok: true })
    const heightOfDoors = (value: number) => set('door-height', ['value'], given(value), 'globals')
    // Only one door follows the global height. Once it has its own, the global one may be anything.
    run('Porte', set('door0', ['height'], given(2)))
    run('Hauteur', heightOfDoors(-2.1))
    const [door] = session.history()
    expect(session.cancelRequest(door?.id ?? '')).toEqual({ ok: false, dependents: [session.history()[1]?.id] })
    run('Correction', heightOfDoors(2.2))
    expect(session.cancelRequest(door?.id ?? '')).toMatchObject({ ok: true })
    // The door follows the global height again, so it cannot go back to -2.10 m: both steps leave together.
    session.undo()
    expect(session.project.globals['door-height']?.value).toEqual(given(2.1))
    expect(history(session).map(([, , undone]) => undone)).toEqual([true, true, true])
    session.redo()
    expect(session.project.globals['door-height']?.value).toEqual(given(2.2))
  })

  test('is refused when what a later door stands in would no longer be a wall', () => {
    const { session, run } = open()
    run('architect', 'Poteau', add('elements', {
      id: 'new-wall', type: 'pillar', storey: 'S0', outline: { points: [[5, 4], [5.3, 4], [5.3, 4.3]] }, base: { level: 'L0' }, top: { level: 'L1' },
    }))
    const id = session.beginRequest('Cloison')
    run('claude', '', { do: 'remove', from: 'elements', id: 'new-wall' }, newWall)
    session.endRequest(id)
    run('architect', 'Porte', newDoor)
    expect(session.cancelRequest(id)).toEqual({ ok: false, dependents: [session.history()[2]?.id] })
  })

  test('an unknown or already cancelled request has nothing to take back', () => {
    const { session, run } = open()
    const id = session.beginRequest('Fenêtre')
    run('claude', '', widen(1.8))
    session.cancelRequest(id)
    expect(session.cancelRequest(id)).toEqual({ ok: false, dependents: [] })
    expect(session.cancelRequest('nothing')).toEqual({ ok: false, dependents: [] })
  })
})

describe('versions', () => {
  test('are named, dated, and come back as a step that can be undone', () => {
    const { clock, session, start, run } = open()
    const id = session.save('Avant-projet')
    clock.now = 5000
    run('architect', 'Vider', { do: 'remove', from: 'elements', id: 'south0' }, set('window1', ['width'], unknown))
    const emptied = session.project
    expect(session.versions()).toEqual([{ id, name: 'Avant-projet', at: 1000 }])

    expect(session.restore(id)?.changed).toContain('solid:south0')
    expect(session.project).toEqual(start)
    expect(session.history().at(-1)).toMatchObject({ label: 'Version « Avant-projet »', author: 'architect', at: 5000 })
    session.undo()
    expect(session.project).toEqual(emptied)
    expect(session.restore('nothing')).toBeNull()
  })
})
