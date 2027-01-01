import { describe, expect, test } from 'vitest'
import { createSession } from '../src/core'
import type { Command, Opening, Project, Value, Wall } from '../src/core'
import { planDrawing } from '../src/draw'
import { accepted, corrected, findingsOf, rejected } from '../src/reading'
import { sampleVilla } from '../src/samples/villa'
import { add, after, building, given, refusal, set, unknown } from './core-sample'

/** What Claude does to something that the architect had drawn. The building: 10 m by 8 m, with a window in « south0 », all confirmed. */

const asked = (value: number): Value => ({ status: 'proposed', value, origin: { kind: 'request', text: 'Élargis' }, certainty: 1 })
const start = building()
const by = (commands: Command[], project = start) => after(project, commands, 'claude')
const said = (project: Project) => findingsOf(project, null).map(({ text }) => text)
const acceptAll = (project: Project) => after(project, accepted(findingsOf(project, null)))
const refuseAll = (project: Project) => after(project, rejected(project, findingsOf(project, null)))

const moved = by([{ do: 'move', ids: ['south0'], by: [0, 1] }])
const gone = by([{ do: 'remove', from: 'elements', id: 'south0' }])

describe('what Claude changed waits for the architect', () => {
  test.each<[string, Command, string]>([
    ['a wall that it moved', { do: 'move', ids: ['south0'], by: [0, 1] }, 'Changement du mur « south 0 » : tracé'],
    ['a wall that it removed', { do: 'remove', from: 'elements', id: 'south0' }, 'Suppression du mur « south 0 »'],
    ['a storey that it renamed', set('S0', ['name'], 'Entresol', 'storeys'), "Changement de l'étage « Entresol » : nom (« RDC » avant)"],
    ['a width that the architect had given', set('window0', ['width'], asked(2)), 'Changement de la fenêtre « F0 » : largeur (1,50 m avant)'],
    ['a storey that it added', add('storeys', { id: 'S9', name: 'Combles', order: 9, level: 'L1' }), "Ajout de l'étage « Combles »"],
  ])('%s', (_name, command, text) => {
    const project = by([command])
    expect(said(project)).toEqual([text])
    expect(said(acceptAll(project))).toEqual([])
    expect(acceptAll(project).replaced).toBeUndefined()
    // Refused, everything is as before.
    expect(refuseAll(project)).toEqual(start)
  })

  test('a wall comes back with its openings, and is counted once', () => {
    expect(Object.keys(gone.elements)).not.toContain('window0')
    expect(findingsOf(gone, null)).toMatchObject([{ change: 'removed', size: '10,00 m', with: ['window0'] }])
    expect(Object.keys(acceptAll(gone).elements)).not.toContain('south0')
  })

  test('what Claude changes twice comes back as the architect left it, and a change that it takes back itself asks nothing', () => {
    const twice = by([{ do: 'move', ids: ['south0'], by: [0, 2] }], moved)
    expect(refuseAll(twice)).toEqual(start)
    expect(by([{ do: 'move', ids: ['south0'], by: [0, -1] }], moved).replaced).toBeUndefined()
  })

  test('removed and added again under the same name, a wall is a change like another', () => {
    const wall = start.elements['south0'] as Wall
    const again = by([add('elements', { ...wall, top: { level: 'L1' }, path: { points: [[0, 1], [10, 1]] }, seen: { status: 'proposed', origin: { kind: 'request', text: 'Refais' }, certainty: 1 } })], gone)
    expect(findingsOf(again, null).filter(({ entry }) => entry === 'south0')).toMatchObject([{ change: 'changed' }])
    expect(refuseAll(again)).toEqual(start)
  })

  test('several changes are refused together, whatever needs what', () => {
    const several = by([
      add('storeys', { id: 'S9', name: 'Combles', order: 9, level: 'L1' }),
      { do: 'remove', from: 'elements', id: 'window0' },
      { do: 'remove', from: 'elements', id: 'south0' },
      { do: 'move', ids: ['partition0'], by: [1, 0] },
      add('elements', { ...start.elements['north0'], id: 'new', storey: 'S9', top: { level: 'L1' }, seen: { status: 'proposed', origin: { kind: 'request', text: 'Ajoute' }, certainty: 1 } }),
      add('elements', { ...start.elements['window0'], id: 'hole', wall: 'north0', position: asked(4), width: asked(1), sill: asked(1), height: asked(1), seen: { status: 'proposed', origin: { kind: 'request', text: 'Ajoute' }, certainty: 1 } }),
    ])
    expect(said(several)).toHaveLength(5)
    expect(refuseAll(several)).toEqual(start)
  })
})

describe('what the architect does in the meantime counts', () => {
  test('a wall moved by Claude, then given another thickness: refusing the move keeps the thickness', () => {
    const mine = after(moved, [set('south0', ['top'], { level: 'L1' })])
    const wall = refuseAll(mine).elements['south0'] as Wall
    expect(wall.path).toEqual((start.elements['south0'] as Wall).path)
    expect(wall.top).toEqual({ level: 'L1' })
  })

  test('a wall moved by Claude, then drawn elsewhere by the architect: nothing is left to review', () => {
    expect(said(after(moved, [set('south0', ['path'], { points: [[0, -1], [10, -1]] })]))).toEqual([])
  })

  test('a width corrected by the architect is settled with the rest', () => {
    const wider = by([set('window0', ['width'], asked(2)), set('window0', ['position'], asked(3))])
    const project = after(wider, corrected(findingsOf(wider, null)[0]!, ['width'], 1.8))
    expect(project.elements['window0'] as Opening).toMatchObject({ width: given(1.8), position: { status: 'confirmed', value: 3 } })
    expect(said(project)).toEqual([])
  })

  test('a value that nobody knew: refused, it is unknown again', () => {
    const open = after(start, [set('window0', ['sill'], unknown)])
    const filled = by([set('window0', ['sill'], asked(0.9))], open)
    expect(filled.replaced).toBeUndefined()
    expect(refuseAll(filled)).toEqual(open)
  })

  test('each step is taken back with what it says', () => {
    const session = createSession(start)
    session.run([{ do: 'move', ids: ['south0'], by: [0, 1] }], { author: 'claude', label: 'Avance le mur' })
    session.run(accepted(findingsOf(session.project, null)), { author: 'architect', label: 'Accepter' })
    session.undo()
    expect(said(session.project)).toHaveLength(1)
    session.undo()
    expect(session.project).toEqual(start)
  })

  test('only the architect accepts or refuses', () => {
    expect(refusal(moved, [{ do: 'review', in: 'elements', id: 'south0', keep: true }], 'claude')).toBe("Seul l'architecte peut accepter ou refuser un changement.")
    expect(refusal(start, [{ do: 'review', in: 'elements', id: 'south0', keep: false }])).toBe('Ce changement de Claude a déjà été accepté ou refusé.')
  })
})

test('the plan says what is to be confirmed until the architect has accepted it', () => {
  const villa = sampleVilla()
  const notes = (project: Project) => {
    const drawing = planDrawing(project, 'ground')
    return 'missing' in drawing ? drawing.missing : drawing.notes
  }
  expect(notes(villa)).toEqual([])
  const shifted = by([{ do: 'move', ids: ['ground-south'], by: [0, 0.1] }], villa)
  expect(notes(shifted).at(-1)).toBe('Valeurs proposées, à confirmer : le mur « Façade sud ».')
  const without = by([{ do: 'remove', from: 'elements', id: 'ground-south-1' }], villa)
  expect(notes(without).at(-1)).toMatch(/^Supprimé par Claude, à confirmer : la fenêtre « .+ »\.$/)
  expect(notes(acceptAll(shifted)).filter((note) => note.includes('à confirmer'))).toEqual([])
  expect(notes(acceptAll(without)).filter((note) => note.includes('à confirmer'))).toEqual([])
}, 30_000)
