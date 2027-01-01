import { describe, expect, test } from 'vitest'
import type { Command, Id, Opening, Project } from '../src/core/types'
import { emptyDraft, started } from '../src/app/projects/start'
import { onNewStorey } from '../src/app/reading/new-storey'
import { createSession, emptyProject, questions } from '../src/core'
import { accepted, compare, corrected, findingsOf, propose, rejected, suggestionsFor } from '../src/reading'
import { sourcesOfAll } from '../src/sheets/notes'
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
    expect(suggested(emptyVilla(), 'feuille plan')).toEqual([])
  })

  test('a plan in a project without any storey, or with a single one', () => {
    const named = (above: number | null) => started('p', { ...emptyDraft(emptyProject('', '').settings), name: 'Atelier', above }, null) as Project
    const [none] = suggested(named(null), 'feuille plan')
    expect(none).toMatchObject({ shows: { kind: 'plan', id: null, name: 'RDC' }, reasons: ["c'est un plan, et le projet n'a pas encore d'étage"] })
    expect(suggested(named(1), 'feuille plan')).toMatchObject([{ shows: { kind: 'plan', name: 'RDC' }, reasons: ["c'est un plan, et le projet n'a que cet étage"] }])
    expect(suggested(named(1), 'feuille plan')[0]!.shows.id).not.toBeNull()

    // One touch adds the storey, at 0,00, and says that the sheet shows it. Its height stays a question.
    const there = after(named(null), sheetOf(named(null), 'new'))
    const project = after(there, onNewStorey(there, 'new', 'RDC')!)
    const [storey, ...others] = Object.values(project.storeys)
    expect([storey!.name, storey!.order, others]).toEqual(['RDC', 0, []])
    expect(project.sheets.new!.shows).toEqual({ kind: 'plan', storey: storey!.id })
    expect(Object.values(project.levels).map(({ name, elevation }) => [name, elevation.status === 'unknown' ? null : elevation.value])).toEqual([['RDC', 0], ['Toiture', null]])
  })

  test('the storey that a plan names is added at once only when it goes next to the others', () => {
    const there = after(emptyVilla(), sheetOf(emptyVilla(), 'new'))
    const names = (name: string) => {
      const commands = onNewStorey(there, 'new', name)
      return commands && Object.values(after(there, commands).storeys).sort((a, b) => a.order - b.order).map((storey) => storey.name)
    }
    expect(names('R+3')).toEqual(['RDC', 'R+1', 'R+2', 'R+3'])
    expect(names('R-1')).toEqual(['R-1', 'RDC', 'R+1', 'R+2'])
    expect(names('R+5')).toBeNull()
  })
})

describe('a question says on which sheets its subject was read', () => {
  const rows = (project: Project, text: string) => sourcesOfAll(project, questions(project).find((question) => question.text.includes(text))!.concerns).map(({ sheet, text }) => [sheet, text])

  test('once for each sheet, however many walls stand on a level', () => {
    const project = read(emptyVilla(), plan)
    const { concerns } = questions(project).find(({ text }) => text.includes('le niveau « R+1 »'))!
    // 14 walls, the stair, the lift and the pillar of the ground floor go up to R+1.
    const kinds = concerns.flatMap(({ in: kind, id }) => (kind === 'elements' ? [project.elements[id]!.type] : []))
    expect([...new Set(kinds)].map((kind) => [kind, kinds.filter((one) => one === kind).length])).toEqual([['wall', 14], ['lift', 1], ['pillar', 1], ['stair', 1]])
    expect(rows(project, 'le niveau « R+1 »')).toEqual([['plan0', '17 éléments relevés']])
  })

  test('and both figures when they disagree', () => {
    const project = read(emptyVilla(), kept('coupe', sectionLines({ first: '3,25' })))
    // The level says 3.20, and the figure beside it 3.25.
    expect(rows(project, 'écrite avec des valeurs différentes')).toEqual(expect.arrayContaining([['coupe', 'Hauteur entre RDC et R+1 3,20 m'], ['coupe', 'Hauteur entre RDC et R+1 3,25 m']]))
  })
})

describe('the architect looks at what was read', () => {
  test('the least certain comes first', () => {
    const lines = groundLines().replace(/"Bureau" "11,65 m²"/, '"Bureau" "11,65 m²" ~30')
    const findings = findingsOf(read(emptyVilla(), kept('plan0', lines)), 'plan0')
    expect(findings[0]).toMatchObject({ text: 'Pièce « Bureau »', certainty: 0.3, group: 'rooms' })
    expect(findings.map(({ certainty }) => certainty)).toEqual(findings.map(({ certainty }) => certainty).sort((a, b) => a - b))
  })

  test('says what is written on the sheet and where', () => {
    const level = findingsOf(villa, 'coupe').find(({ entry }) => entry === 'level1')!
    expect(level).toMatchObject({ text: 'Niveau « R+1 »', isNew: false, values: [{ label: 'Hauteur du niveau', value: 3.2, text: '+3,20' }] })
    // 16 m from the left of the section and 3.20 m up: 446 + 1,616 = 2,062 pixels across, 1,526 - 323 = 1,203 down.
    expect(Math.hypot(level.at![0] - 2062, level.at![1] - 1203)).toBeLessThan(6)
  })

  test('each thing is named with the size that tells it from the others', () => {
    const shown = findingsOf(villa, 'plan0').map(({ text, size }) => `${text} ${size}`)
    // 11.675 m is written along the south façade. The north window goes from 1.65 m to 3.85 m: 2.20 m, and its height is written.
    expect(shown).toEqual(expect.arrayContaining(['Mur extérieur 11,675 m', 'Fenêtre 2,20 × 1,40 m', 'Porte 0,80 × 2,10 m', 'Épaisseur « Cloison » 0,10 m', 'Pièce « Cuisine » ']))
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

  test('the same sheet read again changes nothing by itself, and its differences are shown', () => {
    const again = kept('plan0', groundLines().replace('"Bureau"', '"Chambre"'))
    expect(propose(villa, [again]).commands).toEqual([])
    expect(compare(villa, again)!.differences.map(({ text }) => text)).toEqual(["La pièce « Bureau » s'appelle maintenant « Chambre »"])
  })

  test('a partition that is no longer on the sheet is found, although it ends against walls that are', () => {
    const [gone] = compare(villa, kept('plan0', groundLines().split('\n').filter((line) => !line.startsWith('mur c2 ')).join('\n')))!.differences
    expect(gone).toMatchObject({ kind: 'removed', element: 'lu.plan0.c2', text: "Un mur de l'étage « RDC » n'est plus sur la feuille", commands: [{ do: 'remove', from: 'elements', id: 'lu.plan0.c2' }] })
    // It runs from the line of the façade to the other partition, 3.45 m further and 4.45 m up. On the sheet, its middle is at
    // 493 + 1.725 × 101.01 = 667 pixels across and 1,564 - 4.45 × 101.01 = 1,115 down.
    expect(Math.hypot(gone!.at[0] - 667, gone!.at[1] - 1115)).toBeLessThan(6)
  })

  test('a new wall of a sheet read again waits for the architect, also once its new figures are in the project', () => {
    const lines = `${groundLines()}\nmur n1 cloison 1:640,560 1:640,668 ep "10 cm"\ncote 1:640,560 1:690,560 "1,15"`
    const first = propose(villa, [kept('plan0', lines)])
    const used = first.used.plan0!
    expect(used).toHaveLength(1)
    const next = after(villa, first.commands, 'claude')
    const later = { ...kept('plan0', lines), used }
    expect(propose(next, [later]).commands).toEqual([])
    expect(compare(next, later)!.differences.map(({ kind }) => kind)).toEqual(['added'])
  })

  test('the sheet that the storey was drawn from has nothing to compare', () => {
    const lines = groundLines()
    const { commands, used } = propose(emptyVilla(), [kept('plan0', lines)])
    expect(compare(after(emptyVilla(), commands, 'claude'), { ...kept('plan0', lines), used: used.plan0! })).toBeNull()
  })
})
