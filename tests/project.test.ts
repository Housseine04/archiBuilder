import { describe, expect, test } from 'vitest'
import { analyse, tables } from '../src/project'
import type { Command, Project } from '../src/project'
import { add, after, building, given, set, unknown } from './core-sample'

/**
 * The building of core-sample: 10 × 8 m along the middle of façades 0.40 m thick, with a partition 0.10 m thick at x = 4.
 * Living room: 5.75 × 7.60 = 43.70 m². Bedroom: 3.75 × 7.60 = 28.50 m².
 */
const measured = (...commands: Command[]): Project =>
  after(building(2), [{ do: 'settings', field: ['areaRule'], to: 'finished-faces' }, ...commands])

const printed = (room: string, value: number) => set(room, ['printedArea'], { value, origin: { kind: 'written', sheet: 'sheet' } })
const texts = (project: Project) => analyse(project).warnings.map(({ text }) => text)
const remove = (id: string): Command => ({ do: 'remove', from: 'elements', id })

describe('printed areas', () => {
  test('a gap of more than 5 % raises one question per storey', () => {
    // 46 / 43.70 is 5.3 % more. 30 / 28.50 is 5.3 % more.
    const { questions } = analyse(measured(printed('living0', 46), printed('bedroom0', 30), printed('living1', 46)))
    expect(questions.map(({ kind, text }) => [kind, text])).toEqual([
      ['area', "À l'étage « RDC », des surfaces écrites ne correspondent pas aux surfaces calculées : la pièce « Chambre » fait 30,00 m² sur la feuille et 28,50 m² au calcul ; la pièce « Séjour » fait 46,00 m² sur la feuille et 43,70 m² au calcul. Garder les surfaces calculées ?"],
      ['area', "À l'étage « R+1 », des surfaces écrites ne correspondent pas aux surfaces calculées : la pièce « Séjour » fait 46,00 m² sur la feuille et 43,70 m² au calcul. Garder les surfaces calculées ?"],
    ])
  })

  test('a smaller gap is accepted', () => {
    // 45.80 / 43.70 is 4.8 % more.
    expect(analyse(measured(printed('living0', 45.8))).questions).toEqual([])
  })

  test('the answer holds until the room changes', () => {
    const project = measured(printed('living0', 46))
    const kept = after(project, [{ do: 'answer', question: analyse(project).questions[0]!.id, value: 'keep' }])
    expect(analyse(kept).questions).toEqual([])
    expect(analyse(after(kept, [set('partition0', ['path'], { points: [[4.5, 0], [4.5, 8]] })])).questions).toHaveLength(1)
  })

  test('nothing is compared before the architect chooses how areas are measured', () => {
    const { questions, warnings, rooms } = analyse(after(building(1), [printed('living0', 60)]))
    // Only this choice is asked.
    expect([questions.map(({ id }) => id), warnings, rooms.get('living0')?.area]).toEqual([['setting:areaRule'], [], null])
  })
})

describe('rooms without an area of their own', () => {
  test('two rooms in the same space', () => {
    expect(texts(measured(remove('partition0')))).toEqual([
      'La pièce « Chambre » et la pièce « Séjour » sont dans le même espace : sa surface est comptée plusieurs fois.',
    ])
  })

  test('rooms without a name are counted', () => {
    const nameless = ['bedroom0', 'living0'].map((id) => set(id, ['name'], null))
    const end = 'sont dans le même espace : sa surface est comptée plusieurs fois.'
    expect(texts(measured(remove('partition0'), ...nameless))).toEqual([`2 pièces de l'étage « RDC » ${end}`])
    const third = add('elements', { id: 'office', type: 'room', storey: 'S0', name: 'Bureau', at: [5, 6], use: 'interior' })
    expect(texts(measured(remove('partition0'), ...nameless, third))).toEqual([`2 pièces de l'étage « RDC » et la pièce « Bureau » ${end}`])
  })

  test('a room that is not closed, and one whose mark is in a wall', () => {
    const text = (name: string) => `La surface de la pièce « ${name} » de l'étage « RDC » ne peut pas être calculée : son contour n'est pas fermé, ou son repère est dans un mur.`
    expect(texts(measured(remove('east0')))).toEqual([text('Séjour')])
    expect(texts(measured(set('bedroom0', ['at'], [4, 5])))).toEqual([text('Chambre')])
  })

  test('nothing is said about a room that waits for a value: the question is enough', () => {
    const { questions, warnings } = analyse(measured(set('partition', ['value'], unknown, 'globals')))
    expect(warnings).toEqual([])
    expect(questions).toHaveLength(1)
  })
})

describe('walls that pass through each other', () => {
  const partition = (id: string, points: number[][], more: object = {}) => add('elements', {
    id, type: 'wall', storey: 'S0', name: id, path: { points }, line: 'centre', external: false, assembly: 'light', base: { level: 'L0' }, top: { level: 'L1' }, ...more,
  })
  const text = 'Le mur « cross » et le mur « partition 0 » se traversent : arrêtez l\'un des deux contre l\'autre, sinon leur partie commune est comptée deux fois.'

  test('are shown to the architect, because the place where they cross is in both', () => {
    const project = measured(partition('cross', [[0, 6], [10, 6]]))
    expect(texts(project)).toEqual([text])
    // The areas do not suffer from it: 3.75 m wide, from the façade at 0.20 to the partition at 5.95 m.
    expect(analyse(project).rooms.get('bedroom0')?.area).toBeCloseTo(3.75 * 5.75, 9)
  })

  test('two walls that end against the first one do not cross it', () => {
    expect(texts(measured(partition('left', [[0, 6], [4, 6]]), partition('right', [[4, 6], [10, 6]])))).toEqual([])
  })

  test('a partition that comes out of the façade crosses it', () => {
    expect(texts(measured(set('partition0', ['path'], { points: [[4, -0.3], [4, 8]] })))).toEqual([
      "Le mur « partition 0 » et le mur « south 0 » se traversent : arrêtez l'un des deux contre l'autre, sinon leur partie commune est comptée deux fois.",
    ])
  })

  test('nothing is said when one passes above the other', () => {
    const above = partition('cross', [[0, 6], [10, 6]], { base: { level: 'L0', offset: given(2.85) } })
    expect(texts(measured(above))).toEqual([])
  })
})

describe('stairs and floors', () => {
  const stair = add('elements', {
    id: 'stair', type: 'stair', storey: 'S0', name: 'E1', path: { points: [[5, 1], [9, 1]] }, width: given(1), risers: given(17),
    from: { level: 'L0' }, to: { level: 'L1' }, thickness: given(0.15),
  })
  const hole = (left: number, right: number) => set('slab1', ['holes'], [{ points: [[left, 0.5], [right, 0.5], [right, 1.5], [left, 1.5]] }])

  test('a stair that arrives through a hole in the floor is right', () => {
    expect(texts(measured(stair, hole(5, 9)))).toEqual([])
    // Its first steps may be under the floor.
    expect(texts(measured(stair, hole(6.5, 9)))).toEqual([])
  })

  test('without a hole it runs into the floor', () => {
    expect(texts(measured(stair))).toEqual(["L'escalier « E1 » traverse une dalle de l'étage « R+1 » : il y manque une trémie."])
  })

  test('a hole that is too long leaves it without a floor to arrive on', () => {
    expect(texts(measured(stair, hole(5, 9.5)))).toEqual(["L'escalier « E1 » arrive à 3,05 m, mais aucun plancher n'est à cet endroit."])
  })

  test('nothing is said while the height of the floor is unknown', () => {
    expect(texts(measured(stair, set('slab1', ['top', 'offset'], unknown)))).toEqual([])
  })
})

test('tables follow the order of the storeys, and leave empty what is not known', () => {
  const { rooms, openings } = tables(measured(printed('living0', 45), set('window1', ['width'], unknown)))
  expect(rooms.headings).toEqual(['Étage', 'Pièce', 'Usage', 'Surface (m²)', 'Surface écrite (m²)'])
  expect(rooms.rows.map(({ cells }) => cells)).toEqual([
    ['RDC', 'Chambre', 'Intérieur', 28.5, ''],
    ['RDC', 'Séjour', 'Intérieur', 43.7, 45],
    ['R+1', 'Chambre', 'Intérieur', 28.5, ''],
    ['R+1', 'Séjour', 'Intérieur', 43.7, ''],
  ])
  expect(openings.rows.map(({ cells }) => cells)).toEqual([
    ['RDC', 'F0', 'Fenêtre', 1.5, 1.35, 0.9],
    ['RDC', 'P0', 'Porte', 0.9, 2.1, 0],
    ['R+1', 'F1', 'Fenêtre', null, 1.35, 0.9],
    ['R+1', 'P1', 'Porte', 0.9, 2.1, 0],
  ])
})
