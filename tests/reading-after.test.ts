import { describe, expect, test } from 'vitest'
import type { Command, Id, Opening, Project } from '../src/core/types'
import { createSession } from '../src/core'
import { accepted, compare, corrected, findingsOf, propose, rejected, suggestionsFor } from '../src/reading'
import { after, emptyVilla, firstLines, groundLines, kept, sectionLines } from './reading-villa'

const plan = kept('plan0', groundLines())
const section = kept('coupe', sectionLines())
const readings = [plan, section]
const read = (project: Project, ...all: typeof readings) => after(project, propose(project, all).commands, 'claude')
const villa = read(emptyVilla(), ...readings)
const sheetOf = (project: Project, id: Id, shows: unknown = { kind: 'unknown' }, name?: string): Command[] =>
  [{ do: 'add', to: 'sheets', entry: { id, name: name ?? id, shows, size: [3000, 2121] } }]
const suggested = (project: Project, lines: string, name = 'scan') => {
  const there = after(project, sheetOf(project, 'new', undefined, name))
  return suggestionsFor(there, there.sheets.new!, kept('new', lines), readings)
}

describe('what a sheet shows is suggested', () => {
  test('from its title, its level and its width', () => {
    const [first, ...others] = suggested(villa, firstLines())
    expect(first).toMatchObject({ shows: { kind: 'plan', id: 'storey1', name: 'R+1' } })
    expect(first!.reasons).toEqual(['le titre dit « Plan R+1 »', 'le niveau « +3,20 » y est écrit', 'les marches y vont de 19 à 36', 'même largeur que Plan RDC : 14,90 m'])
    // Another storey may have the same width, which says little.
    expect(others.every(({ certainty }) => certainty < first!.certainty)).toBe(true)
  })

  test('from the numbers of the steps alone: 18 steps go up from the ground floor, so the next ones start at 19', () => {
    const lines = firstLines('Plan').replace(/^niveau.*$/m, '').replace(/^cote.*$/gm, '')
    expect(suggested(villa, lines)).toEqual([{ shows: { kind: 'plan', id: 'storey1', name: 'R+1' }, certainty: 0.6, reasons: ['les marches y vont de 19 à 36'] }])
  })

  test.each([
    ['Plan du rez-de-chaussée', 'storey0'], ['2e étage', 'storey2'], ['Plan du premier étage', 'storey1'], ['Niveau R + 2', 'storey2'],
  ])('« %s »', (title, storey) => {
    expect(suggested(emptyVilla(), `feuille plan "${title}"`)[0]).toMatchObject({ shows: { id: storey } })
  })

  test('with a storey that the project does not have yet', () => {
    expect(suggested(emptyVilla(), 'feuille plan "Sous-sol"')).toEqual([expect.objectContaining({ shows: { kind: 'plan', id: null, name: 'R-1' } })])
  })

  test('for a section and a façade', () => {
    expect(suggested(emptyVilla(), 'feuille coupe "Coupe A-A\'"')[0]).toMatchObject({ shows: { kind: 'section', id: 'A' } })
    expect(suggested(emptyVilla(), 'feuille facade "Élévation vue du bas du plan"').map(({ shows }) => shows.kind)).toEqual(['elevation', 'elevation', 'elevation', 'elevation'])
  })

  test('not at all without a clue', () => {
    expect(suggested(emptyVilla(), 'piece 1:10,10 "Séjour"')).toEqual([])
  })
})

describe('the architect looks at what was read', () => {
  test('the least certain comes first', () => {
    const lines = groundLines().replace(/"Bureau" "11,65 m²"/, '"Bureau" "11,65 m²" ~30')
    const findings = findingsOf(read(emptyVilla(), kept('plan0', lines)), 'plan0')
    expect(findings[0]).toMatchObject({ text: 'La pièce « Bureau »', certainty: 0.3, group: 'rooms' })
    expect(findings.map(({ certainty }) => certainty)).toEqual(findings.map(({ certainty }) => certainty).sort((a, b) => a - b))
  })

  test('says what is written on the sheet and where', () => {
    const level = findingsOf(villa, 'coupe').find(({ entry }) => entry === 'level1')!
    expect(level).toMatchObject({ text: 'Le niveau « R+1 »', isNew: false, values: [{ label: 'Hauteur du niveau', value: 3.2, text: '+3,20' }] })
    // 16 m from the left of the section and 3.20 m up: 446 + 1,616 = 2,062 pixels across, 1,526 - 323 = 1,203 down.
    expect(Math.hypot(level.at![0] - 2062, level.at![1] - 1203)).toBeLessThan(6)
  })

  test('accepts a window: its place, its figures and the window itself', () => {
    const window = findingsOf(villa, 'plan0').filter(({ entry }) => entry === 'lu.plan0.opening1')
    const project = after(villa, accepted(window))
    expect(project.elements['lu.plan0.opening1']).toMatchObject({
      seen: { status: 'confirmed' }, width: { status: 'confirmed', value: 1.5, origin: { kind: 'written', sheet: 'plan0' } }, height: { status: 'unknown' },
    })
    expect(findingsOf(project, 'plan0').some(({ entry }) => entry === 'lu.plan0.opening1')).toBe(false)
  })

  test('accepts a whole sheet at once, and undoes it in one step', () => {
    const session = createSession(villa)
    const result = session.run(accepted(findingsOf(villa, 'plan0')), { author: 'architect', label: 'Accepter Plan RDC' })
    expect(result.ok).toBe(true)
    expect(findingsOf(session.project, 'plan0')).toEqual([])
    session.undo()
    expect(findingsOf(session.project, 'plan0').length).toBe(findingsOf(villa, 'plan0').length)
  })

  test('corrects a width and keeps the rest', () => {
    const window = findingsOf(villa, 'plan0').find(({ entry }) => entry === 'lu.plan0.opening1')!
    const project = after(villa, corrected(window, ['width'], 1.6))
    expect(project.elements['lu.plan0.opening1']).toMatchObject({ seen: { status: 'confirmed' }, width: { value: 1.6, origin: { kind: 'architect' } }, position: { status: 'confirmed', value: 1.15 } })
  })

  test('refuses a wall with its openings, and it does not come back', () => {
    const used = { ...plan, used: propose(emptyVilla(), [plan]).used.plan0! }
    const wall = findingsOf(villa, 'plan0').filter(({ entry }) => entry === 'lu.plan0.sud')
    const project = after(villa, rejected(villa, wall))
    expect(Object.keys(project.elements)).not.toContain('lu.plan0.sud')
    expect(Object.values(project.elements).filter((one) => one.type === 'opening' && one.wall === 'lu.plan0.sud')).toEqual([])
    expect(propose(project, [used]).commands).toEqual([])
  })

  test('refuses a level: it is asked again, and the building keeps the rest', () => {
    const level = findingsOf(villa, 'coupe').filter(({ entry }) => entry === 'level1')
    expect(after(villa, rejected(villa, level)).levels.level1!.elevation).toEqual({ status: 'unknown' })
  })

  test('refuses everything that a sheet brought', () => {
    const project = after(villa, rejected(villa, findingsOf(villa, 'plan0')))
    expect(Object.keys(project.elements)).toEqual([])
    expect(Object.values(project.dimensions).filter(({ sheet }) => sheet === 'plan0')).toEqual([])
  })

  test('Claude cannot accept in the place of the architect', () => {
    expect(() => after(villa, accepted(findingsOf(villa, 'plan0')), 'claude')).toThrow("Seul l'architecte peut confirmer une valeur.")
  })
})

describe('a newer sheet of the same storey', () => {
  const newer = after(villa, sheetOf(villa, 'plan0b', { kind: 'plan', storey: 'storey0' }, 'Plan RDC, indice B'))
  const differences = (change: (lines: string) => string) => compare(newer, kept('plan0b', change(groundLines())))!.differences

  test('without any change gives no difference, although every point is read a little beside', () => {
    expect(differences((lines) => lines)).toEqual([])
  })

  test('gives a door that is gone, a new wall and a new name', () => {
    const found = differences((lines) => `${lines
      .replace(/^porte c1.*$/m, '')
      .replace('"Bureau"', '"Chambre"')}\nmur n1 cloison 1:640,560 1:640,668 ep "10 cm"`)
    expect(found.map(({ kind, text }) => [kind, text])).toEqual([
      ['added', expect.stringMatching(/^Un mur de \d,\d\d m en plus$/)], ['removed', "Une porte de l'étage « RDC » n'est plus sur la feuille"], ['changed', "La pièce « Bureau » s'appelle maintenant « Chambre »"],
    ])
  })

  test('each difference is taken alone, and what it gives is proposed', () => {
    const [wider] = differences((lines) => lines.replace(/^fenetre est (\S+) (\S+)$/m, (_, from: string, to: string) => `fenetre est ${from} ${to} l "1,80"`))
    expect(wider).toMatchObject({ kind: 'changed', element: 'lu.plan0.opening4', text: "Une fenêtre de l'étage « RDC » : 1,80 m de large au lieu de 1,50 m" })
    const project = after(newer, wider!.commands)
    expect(project.elements['lu.plan0.opening4'] as Opening).toMatchObject({ width: { status: 'proposed', value: 1.8, origin: { sheet: 'plan0b' } } })
  })

  test('reading it again adds no second building', () => {
    const { commands, notes } = propose(newer, [kept('plan0b', groundLines())])
    expect(commands.every((command) => command.do === 'add' && command.to === 'dimensions')).toBe(true)
    expect(notes.map(({ text }) => text)).toEqual(['RDC est déjà dessiné : comparez cette feuille avec le projet.'])
  })
})
