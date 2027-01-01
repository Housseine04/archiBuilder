import { describe, expect, test } from 'vitest'
import { answersTo, createSession, questions, resolve, warnings } from '../src/core'
import type { Command, Level, Opening, Preview, Project, Question, Slab, Wall } from '../src/core'
import { depthOf } from '../src/core/solids'
import { analyse } from '../src/project'
import { add, after, building, given, refusal, set, unknown } from './core-sample'
import { bottom, calm, chain, disputed, disputes, edge, face, height, length, level, point, shown, top } from './disputed-building'

const texts = (project: Project) => questions(project).map(({ text }) => text)
const labels = (project: Project, question = questions(project)[0]!) => question.candidates.map(({ label }) => label)
const answer = (question: Question, value: number | 'keep' | 'later', more: object = {}): Command => ({ do: 'answer', question: question.id, value, ...more })
/** The answers of the only question of a project, in the order of its candidates. */
function only(commands: Command[]): { project: Project; question: Question; answers: Preview[] } {
  const project = after(calm(), commands)
  const [question, ...others] = questions(project)
  expect(others).toEqual([])
  return { project, question: question!, answers: answersTo(project, question!.id) }
}
const pointsOf = (project: Project, wall: string) => (project.elements[wall] as Wall).path.points
const elevations = ({ levels }: Project, ...ids: string[]) => ids.map((id) => (levels[id] as Level).elevation).map((value) => ('value' in value ? value.value : null))

describe('a building entered with a contradiction of every kind', () => {
  test('before them, it asks nothing and warns of nothing that they would add', () => {
    expect(questions(calm())).toEqual([])
  })

  test.each(Object.entries(disputes))('%s is one question, in words', (_, { commands, asks }) => {
    expect(texts(after(calm(), commands))).toEqual([asks])
  })

  const project = disputed()
  const open = questions(project)

  test('all together, each one is still asked once, and the most important come first', () => {
    expect(open).toHaveLength(36)
    expect(open.map(({ text }) => text).sort()).toEqual(Object.values(disputes).map(({ asks }) => asks).sort())
    expect(open.map(({ importance }) => importance)).toEqual(open.map(({ importance }) => importance).sort())
  })

  test('each candidate says the value, where it comes from, and what moves', () => {
    for (const { candidates, text } of open) {
      expect(candidates.length, text).toBeGreaterThan(1)
      for (const { label } of candidates) expect(label).toMatch(/écrit sur|mesuré sur|somme des parties|les niveaux actuels|la maquette|Suivre les cotes/)
      // Two buttons never read the same.
      expect(new Set(candidates.map(({ label }) => label)).size).toBe(candidates.length)
    }
  })

  test('each one is answered each way: it is the only one that goes, in one step to undo', () => {
    const ids = open.map(({ id }) => id)
    let count = 0
    for (const question of open) {
      const answers = answersTo(project, question.id)
      expect(answers.map(({ label }) => label).sort()).toEqual(question.candidates.map(({ label }) => label).sort())
      for (const { label, command, changes, after: seen, problem } of answers) {
        count++
        expect(problem, label).toBeUndefined()
        const session = createSession(project)
        expect(session.run([command], { author: 'architect', label: 'Réponse' }).ok).toBe(true)
        // What was shown before is what happens.
        expect(session.project).toEqual(seen)
        expect(questions(session.project).map(({ id }) => id), label).toEqual(ids.filter((id) => id !== question.id))
        expect(session.project.dimensions).toBe(project.dimensions)
        if (label.includes('rien ne bouge')) expect(changes, label).toEqual([])
        else if (/(monte|descend|déplace|gagne|perd|passe)/.test(label)) expect(changes.length, label).toBeGreaterThan(0)
        session.undo()
        expect(session.project).toEqual(project)
      }
    }
    expect(count).toBeGreaterThan(80)
  }, 60_000)

  test('"laisser tel quel" closes it and moves nothing, unless nothing is known yet', () => {
    for (const question of open) {
      if (question.kind === 'missing') {
        expect(refusal(project, [answer(question, 'keep')])).toContain("rien à garder")
        continue
      }
      const kept = after(project, [answer(question, 'keep')])
      expect(questions(kept).map(({ id }) => id)).toEqual(open.map(({ id }) => id).filter((id) => id !== question.id))
      expect(answersTo(project, question.id).length).toBeGreaterThan(0)
      expect(Object.values(kept.elements).map((element) => ('path' in element ? element.path : null)))
        .toEqual(Object.values(project.elements).map((element) => ('path' in element ? element.path : null)))
      expect(elevations(kept, 'L1', 'L3', 'cellar', 'mast2')).toEqual(elevations(project, 'L1', 'L3', 'cellar', 'mast2'))
    }
  }, 60_000)

  test('answering them all leaves a building that asks nothing', () => {
    let left = project
    for (let next = questions(left)[0]; next; next = questions(left)[0]) left = after(left, [answersTo(left, next.id)[0]!.command])
    expect(questions(left)).toEqual([])
    expect(left.dimensions).toEqual(project.dimensions)
  }, 60_000)
})

describe('a value for which two figures were found', () => {
  test('takes the one that is chosen, with where it comes from', () => {
    const { project, answers } = only(disputes.doorWidth!.commands)
    expect((answers[0]!.after.elements.door0 as Opening).width).toEqual({ status: 'confirmed', value: 0.83, origin: { kind: 'written', sheet: 'section', at: [100, 80] } })
    // Until then, the one that is shown stays.
    expect(resolve(project, (project.elements.door0 as Opening).width)).toBe(0.9)
  })

  test('takes any other one that the architect gives, in their name', () => {
    const { project, question } = only(disputes.doorWidth!.commands)
    expect(answersTo(project, question.id, 0.8)).toMatchObject([{ label: '0,80 m', changes: ['door0'] }])
    expect((after(project, [answer(question, 0.8)]).elements.door0 as Opening).width).toEqual(given(0.8))
    expect(answersTo(project, question.id, -1)).toMatchObject([{ changes: [], problem: 'Largeur : il faut une valeur supérieure à zéro.' }])
  })

  test('"laisser tel quel" confirms the one that is shown', () => {
    const { project, question } = only(disputes.doorWidth!.commands)
    expect((after(project, [answer(question, 'keep')]).elements.door0 as Opening).width).toMatchObject({ status: 'confirmed', value: 0.9, origin: { kind: 'written', sheet: 'plan' } })
  })

  test('similar elements with the same figures are answered together, and another one with other figures on its own', () => {
    const project = after(calm(), [...disputes.similarWindows!.commands, set('window0', ['height'], shown(1.35, 1.5))])
    expect(questions(project).map(({ concerns }) => concerns.map(({ id }) => id))).toEqual([['window1', 'window2'], ['window0']])
  })

  test('the same figure read twice is one candidate, with both sheets', () => {
    const project = after(calm(), [set('window0', ['sill'], {
      status: 'unknown', candidates: [0.9, 0.9, 1].map((value, i) => ({ value, certainty: 0.5, origin: { kind: 'written', sheet: i === 0 ? 'plan' : 'section', at: [1, 1] } })),
    })])
    expect(labels(project)).toEqual(['0,90 m, écrit sur les feuilles « Plan RDC » et « Coupe BB »', '1,00 m, écrit sur la feuille « Coupe BB »'])
  })

  test('figures within 1 cm agree, and a single one is only offered', () => {
    expect(questions(after(calm(), [set('door0', ['width'], shown(0.9, 0.91))]))).toEqual([])
    const project = after(calm(), [set('window0', ['sill'], { status: 'unknown', candidates: [{ value: 0.9, certainty: 0.5, origin: { kind: 'written', sheet: 'plan', at: [1, 1] } }] })])
    expect(questions(project)).toMatchObject([{ kind: 'missing', text: "Quelle est la hauteur d'allège de la fenêtre « F0 », en mètres ?", candidates: [{ value: 0.9 }] }])
  })

  test('what was measured is allowed 10 cm, and from 5 cm on it is only to be checked', () => {
    const measured = (value: number) => after(calm(), [set('window0', ['width'], {
      status: 'proposed', value, certainty: 0.5, origin: { kind: 'measured', sheet: 'plan', at: [1, 1], precision: 0.02 }, candidates: [{ value: 1.5, certainty: 0.9, origin: { kind: 'written', sheet: 'section', at: [1, 1] } }],
    })])
    const notes = (project: Project) => warnings(project).map(({ text }) => text)
    expect(questions(measured(1.43))).toEqual([])
    expect(notes(measured(1.43))).toEqual(['La largeur de la fenêtre « F0 » : 1,43 m dans la maquette et 1,50 m, écrit sur la feuille « Coupe BB ». À vérifier.'])
    expect(notes(measured(1.46))).toEqual([])
    expect(questions(measured(1.39))).toHaveLength(1)
  })
})

describe('a written length that the model does not follow', () => {
  test('one end or the other one moves: 3,95 m becomes 4,05 m', () => {
    const { project, answers: [right, left, stay] } = only(disputes.roomWidth!.commands)
    // From the line of the west wall, at 0, to the left face of the partition, whose line is at 4 and which is 0.10 thick: 4 - 0.05 = 3.95.
    expect(right!.label).toBe('4,05 m, écrit sur la feuille « Plan RDC » : le mur « partition 0 » se déplace de 10 cm vers la droite')
    expect(right!.changes).toEqual(['partition0'])
    expect(pointsOf(right!.after, 'partition0')).toEqual([[4.1, 0], [4.1, 8]])

    // The floors, whose edge is on its path, do not go along.
    expect(left!.label).toBe("4,05 m, écrit sur la feuille « Plan RDC » : le mur « west 0 » se déplace de 10 cm vers la gauche, mais une dalle de l'étage « RDC » et une dalle de l'étage « R+1 » restent en place")
    expect(pointsOf(left!.after, 'west0')).toEqual([[-0.1, 8], [-0.1, 0]])
    // The walls that it holds follow it, and the window stays where it is: 1,00 m from the old corner, 1,10 m from the new one.
    expect([pointsOf(left!.after, 'south0'), pointsOf(left!.after, 'north0')]).toEqual([[[-0.1, 0], [10, 0]], [[10, 8], [-0.1, 8]]])
    expect((left!.after.elements.window0 as Opening).position).toEqual(given(1.1))
    expect(left!.changes.toSorted()).toEqual(['north0', 'south0', 'west0', 'window0'])

    expect(stay!.label).toBe('3,95 m, comme dans la maquette : rien ne bouge')
    expect(stay!.after.elements).toBe(project.elements)
  })

  test('another length than the written one can be given: 4,20 - 3,95 = 0,25 m', () => {
    const { project, question } = only(disputes.roomWidth!.commands)
    const [first, second] = answersTo(project, question.id, 4.2)
    expect([first!.label, second!.label]).toEqual(['4,20 m : le mur « partition 0 » se déplace de 25 cm vers la droite', "4,20 m : le mur « west 0 » se déplace de 25 cm vers la gauche, mais une dalle de l'étage « RDC » et une dalle de l'étage « R+1 » restent en place"])
    expect(questions(second!.after)).toEqual([])
    expect(refusal(project, [answer(question, 0)])).toBe('Une distance doit être supérieure à zéro.')
  })

  test('a window grows on the side that is chosen: from 1,00 to 2,50 m, then 2,60 m or 0,90 m', () => {
    const { answers: [right, left] } = only(disputes.windowWidth!.commands)
    const sizes = ({ after: project }: Preview) => { const { position, width } = project.elements.window1 as Opening; return [position, width] }
    expect(sizes(right!)).toEqual([given(1), given(1.6)])
    expect(sizes(left!)).toEqual([given(0.9), given(1.6)])
  })

  test('the side is the one that the architect sees, whichever way the wall was drawn', () => {
    // The north wall goes from right to left: its openings start on the right.
    const project = after(calm(), [
      add('elements', { id: 'back', type: 'opening', storey: 'S0', name: 'F9', wall: 'north0', kind: 'window', position: given(2), width: given(1), sill: given(1), height: given(1) }),
      length('n', 1.1, edge('back', 'start'), edge('back', 'end')),
    ])
    expect(labels(project).slice(0, 2)).toEqual([
      '1,10 m, écrit sur la feuille « Plan RDC » : la fenêtre « F9 » gagne 10 cm à gauche', '1,10 m, écrit sur la feuille « Plan RDC » : la fenêtre « F9 » gagne 10 cm à droite',
    ])
    const [left, right] = answersTo(project, questions(project)[0]!.id)
    expect([(left!.after.elements.back as Opening).position, (right!.after.elements.back as Opening).position]).toEqual([given(2), given(1.9)])
  })

  test('a height above a level only moves what stands on it', () => {
    const { project, answers } = only(disputes.sillAboveLevel!.commands)
    // 1,00 m above R+2, at the foot of the wall. The window keeps its height.
    expect((answers[0]!.after.elements.window2 as Opening).sill).toEqual(given(1))
    expect((answers[0]!.after.elements.window2 as Opening).height).toEqual(given(1.35))
    expect(answers[0]!.after.levels).toBe(project.levels)
  })

  test('a thickness is taken by one of the layers, or by the value that it follows', () => {
    const { answers: [tiles, sand] } = only(disputes.slabThickness!.commands)
    const layers = ({ after: project }: Preview) => project.assemblies.paving!.layers.map(({ thickness }) => resolve(project, thickness))
    // 0.05 + 0.10 = 0.15 m, and 0.18 m is written.
    expect([layers(tiles!), layers(sand!)]).toEqual([[0.08, 0.1], [0.05, 0.13]])
    const screen = only(disputes.wallThickness!.commands).answers[0]!.after
    expect(screen.globals.panel!.value).toEqual(given(0.1))
    expect(depthOf(screen, { assembly: 'panels' })).toBe(0.1)
  })

  test('what followed a shared value and leaves it is told', () => {
    // From 0,00 to 3.05 - 0.20 = 2.85 m, under the slab.
    const { answers } = only([length('e', 2.7, bottom('partition0'), top('partition0'), 'section')])
    expect(answers.map(({ label }) => label)).toEqual([
      '2,70 m, écrit sur la feuille « Coupe BB » : le haut du mur « partition 0 » descend de 15 cm, sans plus suivre « Bas des dalles »',
      '2,70 m, écrit sur la feuille « Coupe BB » : le bas du mur « partition 0 » monte de 15 cm',
      '2,85 m, comme dans la maquette : rien ne bouge',
    ])
    expect((answers[0]!.after.elements.partition0 as Wall).top).toEqual({ level: 'L1', offset: given(-0.35) })
    // The door is measured from the foot of the wall, and stays where it is: 0 - 0.15.
    expect((answers[1]!.after.elements.door0 as Opening).sill).toEqual(given(-0.15))
  })

  test('a length that the model cannot have is refused, and says why', () => {
    const { project, question } = only([length('e', 0.005, face('kiosk', 'path', 'start'), face('kiosk', 'path', 'end'))])
    expect(labels(project)[0]).toBe('0,005 m, écrit sur la feuille « Plan RDC » (impossible : il ne resterait rien du mur « Kiosque »)')
    expect(refusal(project, [answer(question, 0.005)])).toBe('Cette valeur est impossible : il ne resterait rien du mur « Kiosque ».')
    expect(answersTo(project, question.id)[0]).toMatchObject({ changes: [], after: project })
  })

  test('a side of a floor goes parallel to itself: 3,00 m becomes 3,20 m', () => {
    const { answers: [right, left] } = only(disputes.slabSide!.commands)
    const outline = ({ after: project }: Preview) => (project.elements.terrace as Slab).outline.points
    expect(outline(right!)).toEqual([[11, 0], [14.2, 0], [14.2, 4], [11, 4]])
    expect(outline(left!)).toEqual([[10.8, 0], [14, 0], [14, 4], [10.8, 4]])
  })

  test('a figure that runs from a height to a place in plan is refused', () => {
    expect(refusal(calm(), [length('e', 2, level('L0'), face('west0', 'path'))])).toBe("Une cote ne peut pas aller d'une hauteur à un endroit du plan.")
  })

  test('the other written lengths that an answer would no longer follow are told before it is accepted', () => {
    // The living room is written 5,95 m, as it is built: 10 - 4 - 0.05. Moving the partition leaves 5,85 m, and moving the west wall leaves it alone.
    const project = after(calm(), [...disputes.roomWidth!.commands, length('beside', 5.95, face('partition0', 'right'), face('east0', 'path'))])
    const [partition, west, stay] = answersTo(project, questions(project)[0]!.id)
    expect(partition!.raises.map(({ text }) => text)).toEqual([
      'La distance écrite entre le mur « partition 0 » et le mur « east 0 » est de 5,95 m, mais la maquette donne 5,85 m (écart de 0,10 m). Quelle distance retenir ?',
    ])
    expect([west!.raises, stay!.raises]).toEqual([[], []])
  })

  test('figures that turn a corner are compared one by one, and their total only with them', () => {
    // 3,00 m along the south side of the terrace, then 4,00 m along its east side: no straight length of 7,00 m.
    const project = after(calm(), [
      length('c1', 3, point('terrace', 0), point('terrace', 1)), length('c2', 4, point('terrace', 1), point('terrace', 2)), chain('c', 7.3, ['c1', 'c2']),
    ])
    expect(labels(project)).toEqual(['7,30 m, écrit sur la feuille « Plan RDC »', '7,00 m, somme des parties'])
  })

  test('the ridge of a roof is not compared, because only its slopes give it', () => {
    const project = after(building(1), [
      add('elements', { id: 'roof', type: 'roof', storey: 'S0', name: 'Toit', outline: { points: [[0, 0], [10, 0], [10, 8], [0, 8]] }, holes: [], assembly: 'floor', top: { level: 'L1' }, slopes: { 0: given(40), 2: given(40) } }),
      length('e', 9, level('L1'), { kind: 'ridge', element: 'roof' }, 'sheet'), length('f', 9, point('roof', 0), point('roof', 1), 'sheet'),
    ])
    expect(texts(project)).toEqual(["La longueur écrite d'un côté du toit « Toit » est de 9,00 m, mais la maquette donne 10,00 m (écart de 1,00 m). Quelle longueur retenir ?"])
  })

  test('nothing is asked within 1 cm, nor while a value is missing', () => {
    expect(questions(after(calm(), [length('e', 3.96, face('west0', 'path'), face('partition0', 'left'))]))).toEqual([])
    const project = after(calm(), [set('partition', ['value'], unknown, 'globals'), length('e', 4.05, face('west0', 'path'), face('partition0', 'left'))])
    expect(questions(project).map(({ id }) => id)).toEqual(['missing:globals:partition'])
  })
})

describe('figures that follow each other', () => {
  test('a total holds: one of its parts takes the difference, and its neighbours keep their length', () => {
    const { question, answers } = only(disputes.planChain!.commands)
    expect(question.difference).toBe(0.2)
    // 3.95 + 0.10 + 5.95 = 10.00 m, and 10.20 m is written. Each answer moves two walls at most.
    expect(answers.map(({ after: project }) => ['west2', 'partition2', 'east2'].map((id) => pointsOf(project, id)[0]![0]))).toEqual([
      [-0.2, 4, 10], [0, 4, 10.2], [0, 4.2, 10.2], [-0.2, 3.8, 10], [0, 4, 10],
    ])
  })

  test('heights that do not reach their total: the lowest level stays', () => {
    const { answers } = only(disputes.heightChain!.commands)
    // 10.00 + 2.00 + 2.50 = 14.50 m, and 4.70 m are written in all.
    expect(answers.map(({ after: project }) => elevations(project, 'mast0', 'mast1', 'mast2'))).toEqual([[10, 12, 14.7], [10, 12.2, 14.7], [10, 12, 14.5]])
  })

  test('two figures that only one wall contradicts are one question', () => {
    const { project, answers: [follow, stay] } = only(disputes.twoInARow!.commands)
    // Walls at 20, 23 and 27 m. Written: 3.30 and 3.70 m, so that the middle one is at 23.30 m.
    expect(['a0', 'a1', 'a2'].map((id) => pointsOf(follow!.after, id)[0]![0])).toEqual([20, 23.3, 27])
    expect(stay!.after.elements).toBe(project.elements)
    expect(questions(stay!.after)).toEqual([])
  })

  test('a figure on its own takes its neighbours along, and the total is not asked afterwards', () => {
    const { answers } = only(disputes.oneInARow!.commands)
    // Walls at 20, 23 and 27 m. Written: 3.20 m, then 4.00 m.
    expect(answers.map(({ after: project }) => ['b0', 'b1', 'b2'].map((id) => pointsOf(project, id)[0]![0]))).toEqual([[19.8, 23, 27], [20, 23.2, 27.2], [20, 23, 27]])
    expect(answers.map((one) => questions(one.after))).toEqual([[], [], []])
  })

  test('a total of totals: the parts of its parts are compared with the building', () => {
    const project = after(calm(), [
      ...disputes.twoInARow!.commands, length('a2', 0.1, face('a2', 'path', 'start'), face('a2', 'right', 'start')), chain('all', 7.25, ['a', 'a2']),
    ])
    // 7.00 m is a total that its parts reach. Then 7.00 + 0.10 = 7.10 m for 7.25 m.
    expect(texts(project)).toContain('Sur la feuille « Plan RDC », la cote totale est de 7,25 m, mais ses parties font 7,10 m (7,00 m + 0,10 m), soit un écart de 0,15 m. Quelle valeur retenir ?')
  })

  test('without a place in the building, the choice is only remembered', () => {
    const { project, question } = only(disputes.untiedChain!.commands)
    expect(labels(project)).toEqual(['6,90 m, écrit sur la feuille « Plan RDC »', '6,75 m, somme des parties'])
    const answered = after(project, [answer(question, 6.9)])
    expect(answered.settled).toEqual({ [question.id]: { choice: 6.9 } })
  })
})

describe('questions that follow from one another', () => {
  test('a value and the lengths that say the same are one question, and one answer settles them', () => {
    const project = after(calm(), [
      set('L1', ['elevation'], shown(3.05, 3.12), 'levels'), height('h1', 3.05, 'L0', 'L1'), height('h2', 3.12, 'L0', 'L1', 'sheet'),
      set('window1', ['width'], shown(1.5, 1.6)), length('w', 1.6, edge('window1', 'start'), edge('window1', 'end')),
    ])
    const open = questions(project)
    expect(open.map(({ text }) => text.split(' (')[0])).toEqual([
      'On trouve deux valeurs pour la hauteur du niveau « R+1 » : 3,05 m et 3,12 m', 'On trouve deux valeurs pour la largeur de la fenêtre « F1 » : 1,50 m et 1,60 m',
    ])
    for (const question of open) {
      for (const one of answersTo(project, question.id)) expect(questions(one.after).map(({ id }) => id), one.label).toEqual(open.map(({ id }) => id).filter((id) => id !== question.id))
    }
  })

  test('a missing level between two written heights is one question, with both sheets', () => {
    const { question, answers } = only([set('L1', ['elevation'], unknown, 'levels'), height('h1', 3.05, 'L0', 'L1'), height('h2', 3.12, 'L0', 'L1', 'sheet')])
    expect(question).toMatchObject({
      kind: 'missing', difference: 0.07, text: 'On trouve deux valeurs pour la hauteur du niveau « R+1 » : 3,05 m et 3,12 m (écart de 0,07 m). Laquelle retenir ?',
    })
    expect(answers.map(({ label }) => label)).toEqual([
      '3,05 m, soit 3,05 m au-dessus de « RDC », écrit sur la feuille « Coupe BB »', '3,12 m, soit 3,12 m au-dessus de « RDC », écrit sur la feuille « Coupe A »',
    ])
    expect(answers.map((one) => questions(one.after))).toEqual([[], []])
  })

  test('a missing value is offered what the written lengths say of it', () => {
    const width = only([set('door0', ['width'], unknown), length('e', 0.83, edge('door0', 'start'), edge('door0', 'end'))])
    expect(width.question).toMatchObject({ kind: 'missing', candidates: [{ value: 0.83, label: '0,83 m, écrit sur la feuille « Plan RDC »', origin: { kind: 'written', sheet: 'plan' } }] })
    // The right face of the west wall is at 0.20 m, and the window at 1.00 m from it: 1.20 m from the start of its wall.
    const place = only([set('window0', ['position'], unknown), length('e', 1, face('west0', 'left'), edge('window0', 'start'))])
    expect(place.answers).toMatchObject([{ label: '1,20 m, pour 1,00 m écrit sur la feuille « Plan RDC »', changes: ['window0'] }])
    expect(questions(place.answers[0]!.after)).toEqual([])
  })

  test('a figure that is written once more, and differs, is asked again', () => {
    const { project, question } = only(disputes.roomWidth!.commands)
    const answered = after(project, [answer(question, 4.05)])
    expect(questions(after(answered, [length('again', 4.05, face('west0', 'path'), face('partition0', 'left'), 'section')]))).toEqual([])
    expect(questions(after(answered, [length('again', 4.3, face('partition0', 'left'), face('west0', 'path'), 'section')]))).toHaveLength(1)
  })
})

describe('« Je ne sais pas »', () => {
  const project = after(calm(), [...disputes.twoHeights!.commands, ...disputes.roomWidth!.commands, ...disputes.doorWidth!.commands])
  const [first, second, third] = questions(project) as [Question, Question, Question]

  test('leaves the question open, last in the list, and changes nothing else', () => {
    const put = after(project, [answer(first, 'later')])
    expect(questions(put)).toEqual([second, third, { ...first, isLater: true }])
    expect({ ...put, settled: {} }).toEqual({ ...project, settled: {} })
    // Two of them keep their order.
    expect(questions(after(put, [answer(second, 'later')])).map(({ id }) => id)).toEqual([third.id, first.id, second.id])
  })

  test('it stays there while something else changes, until it is answered', () => {
    const put = after(project, [answer(first, 'later'), set('window0', ['sill'], given(1))])
    expect(questions(put).at(-1)?.id).toBe(first.id)
    const answered = after(put, [answer(first, 3.12)])
    expect(questions(answered).map(({ id }) => id)).toEqual([second.id, third.id])
    expect(answered.settled).toEqual({ [first.id]: { choice: 3.12 } })
  })

  test('it comes back to its place with a new figure', () => {
    const put = after(project, [answer(first, 'later'), height('h9', 3.2, 'L0', 'L1')])
    expect(questions(put)[0]).toMatchObject({ concerns: expect.arrayContaining([{ in: 'dimensions', id: 'h9' }]) })
    expect(questions(put)[0]?.isLater).toBeUndefined()
  })

  test('it is one step to undo, and only the architect says it', () => {
    const session = createSession(project)
    session.run([answer(first, 'later')], { author: 'architect', label: 'Je ne sais pas' })
    session.undo()
    expect(questions(session.project)).toEqual(questions(project))
    expect(refusal(project, [answer({ ...first, id: 'nothing' }, 'later')])).toBe("Cette question n'existe plus.")
  })
})

describe('what no figure answers', () => {
  test('a layer that nobody has explained: its role is chosen', () => {
    const { project, question, answers } = only([set('facade', ['layers', 1, 'role'], 'unknown', 'assemblies')])
    expect(question).toMatchObject({ kind: 'choice', text: 'À quoi sert la couche « Isolant » dans la composition « Mur de façade » ?' })
    expect(answers.map(({ label, after: next }) => [label, next.assemblies.facade!.layers[1]!.role])).toEqual([
      ['Structure porteuse', 'structure'], ['Isolant', 'insulation'], ["Lame d'air", 'cavity'], ['Finition', 'finish'],
    ])
    expect(answers.map((one) => questions(one.after))).toEqual([[], [], [], []])
    expect(refusal(project, [answer(question, 7)])).toBe("Cette réponse n'est plus proposée.")
  })

  test('a footing whose end is not known: it is drawn, or kept as it is', () => {
    const { project, question } = only([set('footing', ['extent'], 'unknown')])
    expect(question).toMatchObject({ kind: 'drawing', candidates: [], text: "La fondation « SF1 » n'est dessinée que là où les feuilles la montrent. Jusqu'où va-t-elle ?" })
    expect(refusal(project, [answer(question, 2)])).toContain('dessinez le contour complet')
    const kept = after(project, [answer(question, 'keep')])
    expect(kept.elements.footing).toEqual(calm().elements.footing)
  })
})

describe('the settings that describe the land', () => {
  const heights = (above: 'zero' | 'sea') => ({
    outline: { points: [[-20, -20], [30, -20], [30, 30], [-20, 30]] }, marks: [{ id: 'gate', kind: 'point', name: 'Portail', at: [-10, 0], height: { above, value: unknown } }],
    digs: [{ id: 'well', kind: 'well', outline: { points: [[0, -3], [3, -3], [3, -1], [0, -1]] }, bottom: { level: 'cellar', offset: unknown }, sides: Array.from({ length: 4 }, () => ({ hold: 'wall', thickness: unknown })) }],
  })

  test('are asked for when they were begun, and never when they are absent', () => {
    const project = after(calm(), [{ do: 'settings', field: ['groundLevel'], to: unknown }, { do: 'settings', field: ['ground'], to: heights('sea') }])
    expect(questions(project).map(({ setting, text }) => [setting?.join('.'), text]).sort()).toEqual([
      ['ground.digs.0.bottom.offset', 'Quel est le décalage entre le niveau « Cave » et le fond de la cour anglaise, en mètres ?'],
      ['ground.digs.0.sides.0.thickness', "Quelle est l'épaisseur des murs de soutènement de la cour anglaise, en mètres ?"],
      ['ground.marks.0.height.value', 'À quelle hauteur se trouve le point « Portail », en mètres au-dessus de la mer ?'],
      ['ground.zero', 'À quelle altitude se trouve le niveau 0,00, en mètres au-dessus de la mer ?'],
      ['groundLevel', 'À quelle hauteur se trouve le sol extérieur, en mètres par rapport au niveau 0,00 ?'],
    ])
  })

  test('take the answer, on all the sides of a light well at once', () => {
    let project = after(calm(), [{ do: 'settings', field: ['ground'], to: heights('zero') }])
    for (const question of questions(project)) project = after(project, [answer(question, 0.2)])
    expect(questions(project)).toEqual([])
    expect(project.settings.ground!.digs[0]).toMatchObject({ bottom: { level: 'cellar', offset: given(0.2) }, sides: Array.from({ length: 4 }, () => ({ thickness: given(0.2) })) })
  })
})

describe('rooms with the same name', () => {
  const toilet = (id: string, at: number[], storey = 'S0'): Command =>
    add('elements', { id, type: 'room', storey, name: 'WC', at, use: 'interior', printedArea: { value: 9, origin: { kind: 'written', sheet: 'sheet' } } })
  const asks = (...commands: Command[]) => {
    const project = after(building(2), commands)
    return questions(project, new Map([['wc1', 4], ['wc2', 5], ['wc3', 6]])).map(({ text, candidates }) => [text, candidates[0]!.label])
  }

  test('are told apart by the room that is nearest to each', () => {
    // At 2 m from the bedroom and at 5 m from the living room, and the other way round.
    const [[text, label]] = asks(toilet('wc1', [2, 6]), toilet('wc2', [7, 6])) as [[string, string]]
    expect(text).toContain('la pièce « WC » près de « Chambre » fait 9,00 m² sur la feuille et 4,00 m² au calcul ; la pièce « WC » près de « Séjour » fait 9,00 m² sur la feuille et 5,00 m² au calcul')
    expect(label).toBe('WC près de « Chambre » : 9,00 m² sur la feuille')
  })

  test('are numbered when no room is nearer to one of them', () => {
    const [[text]] = asks(toilet('wc1', [7, 6]), toilet('wc2', [7, 6])) as [[string]]
    expect(text).toContain('la pièce « WC » (1 sur 2) fait')
    expect(text).toContain('la pièce « WC » (2 sur 2) fait')
  })

  test('on two storeys, the storey is said', () => {
    expect(asks(toilet('wc1', [2, 6]), toilet('wc3', [2, 6], 'S1')).map(([text]) => text!.split(',')[0])).toEqual(["À l'étage « RDC »", "À l'étage « R+1 »"])
    const open = after(building(2), [{ do: 'settings', field: ['areaRule'], to: 'finished-faces' }, { do: 'remove', from: 'elements', id: 'east0' }])
    expect(analyse(open).warnings.map(({ text }) => text)).toContain("La surface de la pièce « Séjour » de l'étage « RDC » ne peut pas être calculée : son contour n'est pas fermé, ou son repère est dans un mur.")
  })
})
