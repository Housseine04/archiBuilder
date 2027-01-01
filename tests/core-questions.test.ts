import { describe, expect, test } from 'vitest'
import { emptyProject, questions, resolve } from '../src/core'
import type { Command, Opening, Project } from '../src/core'
import { add, after, building, given, measured, refusal, set, unknown, written } from './core-sample'

const texts = (project: Project) => questions(project).map((question) => question.text)
const answer = (question: string | undefined, value: number | 'keep'): Command => ({ do: 'answer', question: question ?? '', value })
const height = (id: string, value: number, from = 'L0', to = 'L1') =>
  add('dimensions', { id, sheet: 'sheet', value, measures: { kind: 'levels', from, to } })

describe('missing values', () => {
  test('a complete building asks nothing', () => {
    expect(questions(building())).toEqual([])
  })

  test('similar elements are asked once, and one answer fills them all', () => {
    const project = after(building(), [
      set('door0', ['width'], unknown), set('door1', ['width'], unknown), set('door2', ['width'], unknown), set('window1', ['width'], unknown),
    ])
    expect(texts(project)).toEqual([
      'Quelle est la largeur des 3 portes intérieures (« RDC », « R+1 » et « R+2 »), en mètres ?',
      'Quelle est la largeur de la fenêtre « F1 », en mètres ?',
    ])
    const [doors] = questions(project)
    const answered = after(project, [answer(doors?.id, 0.83)])
    for (const id of ['door0', 'door1', 'door2']) expect((answered.elements[id] as Opening).width).toEqual(given(0.83))
    expect(texts(answered)).toEqual(['Quelle est la largeur de la fenêtre « F1 », en mètres ?'])
  })

  test('the question keeps its id while the group shrinks', () => {
    const one = after(building(), [set('door0', ['width'], unknown), set('door1', ['width'], unknown)])
    const two = after(one, [set('door1', ['width'], given(0.9))])
    expect(questions(two)[0]?.id).toBe(questions(one)[0]?.id)
  })

  test('a position is asked for each opening, because one answer cannot suit them all', () => {
    const project = after(building(), [set('window0', ['position'], unknown), set('window1', ['position'], unknown)])
    expect(texts(project).sort()).toEqual([
      'À quelle distance du début de son mur se trouve la fenêtre « F0 », en mètres ?',
      'À quelle distance du début de son mur se trouve la fenêtre « F1 », en mètres ?',
    ])
  })

  test('a global value is asked once, with everything that follows it', () => {
    const project = after(building(), [set('door-height', ['value'], unknown, 'globals')])
    const [question, ...others] = questions(project)
    expect(others).toEqual([])
    expect(question).toMatchObject({ kind: 'missing', importance: 3, text: 'Quelle est la valeur de « Hauteur des portes intérieures », en mètres ?', candidates: [] })
    expect(question?.concerns.map(({ id }) => id)).toEqual(['door-height', 'door0', 'door1', 'door2'])
    const answered = after(project, [answer(question?.id, 2.05)])
    expect(answered.globals['door-height']?.value).toEqual(given(2.05))
    expect(resolve(answered, (answered.elements.door2 as Opening).height)).toBe(2.05)
  })

  test('a layer is asked once for its composition', () => {
    const project = after(building(), [set('facade', ['layers', 0, 'thickness'], unknown, 'assemblies')])
    expect(texts(project)).toEqual(["Quelle est l'épaisseur de la couche « Bloc » dans la composition « Mur de façade », en mètres ?"])
    expect(after(project, [answer(questions(project)[0]?.id, 0.2)]).assemblies.facade?.layers[0]?.thickness).toEqual(given(0.2))
  })

  test('nothing is asked about values that no element uses', () => {
    const project = after(building(), [
      add('globals', { id: 'spare', name: 'Inutilisée', unit: 'm', value: unknown }),
      add('levels', { id: 'spare', name: 'Inutilisé', elevation: unknown }),
      add('assemblies', { id: 'spare', name: 'Inutilisée', layers: [{ name: 'x', role: 'structure', thickness: { global: 'spare' } }] }),
    ])
    expect(questions(project)).toEqual([])
  })

  test('levels come first, then walls and stairs, then openings', () => {
    const project = after(building(), [
      set('window0', ['sill'], unknown),
      add('elements', {
        id: 'stair', type: 'stair', storey: 'S0', name: 'E1', path: { points: [[5, 1], [9, 1]] }, width: unknown, risers: unknown,
        from: { level: 'L0' }, to: { level: 'L1' }, thickness: given(0.15),
      }),
      set('L2', ['elevation'], unknown, 'levels'),
      set('south0', ['top'], { level: 'L1', offset: unknown }),
    ])
    const asked = questions(project)
    expect(asked.map(({ importance }) => importance)).toEqual([1, 1, 2, 2, 3])
    expect(asked.map(({ text }) => text)).toEqual([
      'À quelle hauteur se trouve le niveau « R+2 », en mètres par rapport au niveau 0,00 ?',
      'Quel est le décalage entre le niveau « R+1 » et le haut du mur « south 0 », en mètres ?',
      "Combien de contremarches compte l'escalier « E1 » ?",
      "Quelle est la largeur de l'escalier « E1 », en mètres ?",
      "Quelle est la hauteur d'allège de la fenêtre « F0 », en mètres ?",
    ])
  })

  test('a window has a sill, and a door a threshold', () => {
    const project = after(building(), [set('window0', ['sill'], unknown), set('door0', ['sill'], unknown)])
    expect(questions(project).map(({ text }) => text)).toEqual(['Quelle est la hauteur du seuil de la porte « P0 », en mètres ?', "Quelle est la hauteur d'allège de la fenêtre « F0 », en mètres ?"])
  })

  test('an answer that has no sense is refused, and nothing can be kept', () => {
    const project = after(building(), [set('door0', ['width'], unknown)])
    const id = questions(project)[0]?.id
    expect(refusal(project, [answer(id, -1)])).toBe('Largeur : il faut une valeur supérieure à zéro.')
    expect(refusal(project, [answer(id, 'keep')])).toContain("rien à garder")
  })

  test('openings without a name that need one answer each are asked with different texts', () => {
    const window = (id: string, at: number) => add('elements', {
      id, type: 'opening', storey: 'S0', wall: 'north0', kind: 'window', position: at === 0 ? unknown : given(at), width: given(1), sill: given(0.9), height: given(1.2),
    })
    const [first, second, ...others] = texts(after(building(), [window('a', 0), window('b', 0), window('c', 6)]))
    expect(others).toEqual([])
    expect(first).toBe('À quelle distance du début de son mur se trouve une fenêtre extérieure du mur « north 0 », en mètres ? (1 sur 2)')
    expect(second).toBe('À quelle distance du début de son mur se trouve une fenêtre extérieure du mur « north 0 », en mètres ? (2 sur 2)')
  })

  test('a written height offers the elevation of the level it leads to: 3,05 + 2,80 = 5,85 m', () => {
    const project = after(building(), [set('L2', ['elevation'], unknown, 'levels'), height('h', 2.8, 'L1', 'L2')])
    const [question] = questions(project)
    expect(question).toMatchObject({ id: 'missing:levels:L2', candidates: [{ value: 5.85, origin: { kind: 'calculated' } }] })
    expect(question?.candidates[0]?.label).toBe('5,85 m, soit 2,80 m au-dessus de « R+1 »')
    // The value is offered, not taken.
    expect(project.levels.L2?.elevation).toEqual(unknown)
  })

  test('the same height read from top to bottom offers the same elevation', () => {
    const missing = set('L1', ['elevation'], unknown, 'levels')
    for (const written of [height('h', 3.05, 'L0', 'L1'), height('h', 3.05, 'L1', 'L0')]) {
      // L1 is the roof here. No storey stands on it, but the walls go up to it.
      expect(questions(after(building(1), [missing, written]))[0]?.candidates.map(({ value }) => value)).toEqual([3.05])
    }
  })
})

describe('contradictions between written values', () => {
  test('two heights for the same levels: 3,12 - 3,05 = 0,07 m', () => {
    const project = after(building(), [height('a', 3.05), height('b', 3.12, 'L1', 'L0')])
    const [question, ...others] = questions(project)
    expect(others).toEqual([])
    expect(question).toMatchObject({
      kind: 'contradiction', importance: 1, difference: 0.07,
      text: 'La hauteur entre « RDC » et « R+1 » est écrite avec des valeurs différentes : 3,05 m et 3,12 m (écart de 0,07 m). Les niveaux donnent 3,05 m. Quelle hauteur retenir ?',
    })
    expect(question?.candidates.map(({ value, origin }) => [value, origin.kind])).toEqual([[3.05, 'written'], [3.12, 'written'], [3.12, 'written']])
    expect(question?.candidates.map(({ label }) => label)).toEqual([
      '3,05 m, écrit sur la feuille « Coupe A » : rien ne bouge',
      '3,12 m, écrit sur la feuille « Coupe A » : le niveau « R+1 » monte de 7 cm',
      '3,12 m, écrit sur la feuille « Coupe A » : le niveau « R+1 » et tous ceux du dessus montent de 7 cm',
    ])
  })

  test('a difference of exactly 1 cm is accepted, 1,1 cm is not', () => {
    expect(questions(after(building(), [height('a', 3.05), height('b', 3.06)]))).toEqual([])
    expect(questions(after(building(), [height('a', 3.05), height('b', 3.061)]))).toHaveLength(1)
  })

  test('the chosen height moves the level and the question does not come back', () => {
    const project = after(building(), [height('a', 3.05), height('b', 3.12)])
    const answered = after(project, [answer(questions(project)[0]?.id, 3.12)])
    expect(answered.levels.L1?.elevation).toEqual(given(3.12))
    expect(answered.levels.L2).toEqual(project.levels.L2)
    expect(answered.dimensions).toEqual(project.dimensions)
    expect(questions(answered)).toEqual([])
  })

  test('it comes back when a written value changes, or when the level leaves the chosen height', () => {
    const project = after(building(), [height('a', 3.05), height('b', 3.12)])
    const answered = after(project, [answer(questions(project)[0]?.id, 3.12)])
    expect(questions(after(answered, [set('b', ['value'], 3.2, 'dimensions')]))).toHaveLength(1)
    const [again] = questions(after(answered, [set('L1', ['elevation'], given(3), 'levels')]))
    expect(again?.text).toBe('La hauteur retenue entre « RDC » et « R+1 » est de 3,12 m, mais les niveaux donnent 3,00 m (écart de 0,12 m). Quelle hauteur retenir ?')
  })

  test('it does not come back when one of its values is read once more, on another sheet', () => {
    const project = after(building(), [height('a', 3.05), height('b', 3.12)])
    const answered = after(project, [answer(questions(project)[0]?.id, 3.12)])
    expect(questions(after(answered, [height('c', 3.05)]))).toEqual([])
    expect(questions(after(answered, [height('c', 3.2)]))).toHaveLength(1)
  })

  test('"keep" leaves the building as it is, until the levels change', () => {
    const project = after(building(), [height('a', 3.0), height('b', 3.12)])
    const [question] = questions(project)
    const kept = after(project, [answer(question?.id, 'keep')])
    expect(kept.levels).toEqual(project.levels)
    expect(kept.settled[question?.id ?? '']).toEqual({ choice: 'keep' })
    expect(questions(kept)).toEqual([])
    expect(questions(after(kept, [set('L1', ['elevation'], given(3.3), 'levels')]))).toHaveLength(1)
  })

  test('a total height against the levels: 9,15 m in the model, 9,00 m written', () => {
    const project = after(building(), [height('total', 9, 'L0', 'L3')])
    const [question] = questions(project)
    expect(question).toMatchObject({ kind: 'contradiction', difference: 0.15 })
    // The architect may also choose a third value.
    const answered = after(project, [answer(question?.id, 9.1)])
    expect(answered.levels.L3?.elevation).toEqual(given(9.1))
    expect(questions(answered)).toEqual([])
  })

  test('under the ground, the lower level moves and level 0,00 stays: 0 - 2,60 = -2,60 m', () => {
    const project = after(building(), [
      add('levels', { id: 'cellar', name: 'Cave', elevation: given(-2.5) }),
      height('h', 2.6, 'cellar', 'L0'),
    ])
    const answered = after(project, [answer(questions(project)[0]?.id, 2.6)])
    expect(answered.levels.cellar?.elevation).toEqual(given(-2.6))
    expect(answered.levels.L0?.elevation).toEqual(given(0))
  })

  test('a chain that does not reach its total: 1,20 + 3,40 + 2,15 = 6,75 m for 6,90 m', () => {
    const length = (id: string, value: number) => add('dimensions', { id, sheet: 'sheet', value, measures: { kind: 'length', label: id } })
    const chain = (value: number) => add('dimensions', { id: 'total', sheet: 'sheet', value, measures: { kind: 'chain', parts: ['p1', 'p2', 'p3'] } })
    const parts = [length('p1', 1.2), length('p2', 3.4), length('p3', 2.15)]
    expect(questions(after(building(), [...parts, chain(6.75)]))).toEqual([])
    expect(questions(after(building(), [...parts, chain(6.76)]))).toEqual([])

    const project = after(building(), [...parts, chain(6.9)])
    const [question] = questions(project)
    expect(question).toMatchObject({
      kind: 'contradiction', difference: 0.15, candidates: [{ value: 6.9 }, { value: 6.75, origin: { kind: 'calculated' } }],
      text: 'Sur la feuille « Coupe A », la cote totale est de 6,90 m, mais ses parties font 6,75 m (1,20 m + 3,40 m + 2,15 m), soit un écart de 0,15 m. Quelle valeur retenir ?',
    })
    expect(question?.concerns.map(({ id }) => id)).toEqual(['total', 'p1', 'p2', 'p3'])
    expect(refusal(project, [answer(question?.id, -999)])).toBe('Une cote doit être supérieure à zéro.')
    const answered = after(project, [answer(question?.id, 6.75)])
    expect(questions(answered)).toEqual([])
    expect(answered.settled[question?.id ?? '']).toEqual({ choice: 6.75 })
    expect(questions(after(answered, [set('p1', ['value'], 1.25, 'dimensions')]))).toHaveLength(1)
  })
})

describe('written values against measured ones', () => {
  const measuredAt = (value: number, writtenHeight: number, to = 'L1') => after(building(), [
    set(to, ['elevation'], measured(value), 'levels'), height('h', writtenHeight, 'L0', to),
  ])

  test('a small height tolerates 10 cm: 3,05 m written, 3,14 m then 3,16 m measured', () => {
    expect(questions(measuredAt(3.14, 3.05))).toEqual([])
    expect(questions(measuredAt(3.16, 3.05))).toHaveLength(1)
  })

  test('a large height tolerates 2 %: 9,15 x 0,02 = 0,183 m', () => {
    expect(questions(measuredAt(9.33, 9.15, 'L3'))).toEqual([])
    expect(questions(measuredAt(9.34, 9.15, 'L3'))).toHaveLength(1)
  })

  test('the limits come from the settings of the project', () => {
    const strict = after(measuredAt(3.1, 3.05), [{ do: 'settings', field: ['tolerance', 'length'], to: 0.02 }, { do: 'settings', field: ['tolerance', 'ratio'], to: 0 }])
    expect(questions(strict)).toHaveLength(1)
  })
})

describe('printed areas', () => {
  const project = after(building(1), [
    set('living0', ['printedArea'], { value: 50, origin: { kind: 'written', sheet: 'sheet' } }),
    set('bedroom0', ['printedArea'], { value: 28.5, origin: { kind: 'written', sheet: 'sheet' } }),
  ])

  test('are not compared before the areas are calculated', () => {
    expect(questions(project)).toEqual([])
    expect(questions(project, new Map([['living0', null]]))).toEqual([])
  })

  test('raise one question per storey beyond 5 %: 50 for 44 is 13,6 %, 28,5 for 28 is 1,8 %', () => {
    const areas = new Map([['living0', 44], ['bedroom0', 28]])
    const [question, ...others] = questions(project, areas)
    expect(others).toEqual([])
    expect(question).toMatchObject({ kind: 'area', difference: 6, concerns: [{ id: 'living0' }] })
    expect(question?.text).toContain('la pièce « Séjour » fait 50,00 m² sur la feuille et 44,00 m² au calcul')
    expect(refusal(project, [answer(question?.id, 50)])).toContain('toujours calculée')
    const kept = after(project, [answer(question?.id, 'keep')])
    expect(questions(kept, areas)).toEqual([])
    expect(questions(kept, new Map([['living0', 40]]))).toHaveLength(1)
  })

  test('a room already answered is not asked again when another one differs', () => {
    const areas = new Map([['living0', 44], ['bedroom0', 28]])
    const kept = after(project, [answer(questions(project, areas)[0]?.id, 'keep')])
    // 32 for 28 is 14.3 % more.
    const read = after(kept, [set('bedroom0', ['printedArea'], { value: 32, origin: { kind: 'written', sheet: 'sheet' } })])
    expect(questions(read, areas).map(({ concerns }) => concerns.map(({ id }) => id))).toEqual([['bedroom0']])
  })

  test('an answer to a question that was never asked is refused', () => {
    for (const id of ['area:S0#bidon', 'area:S0#living0=50/49', 'area:S1#living0=50/44', 'area:S0']) {
      expect(refusal(project, [answer(id, 'keep')])).toBe("Cette question n'existe plus.")
    }
  })
})

test('an unfinished project with nothing but written heights asks for its levels, and invents none', () => {
  const project = after(emptyProject('p', 'Essai'), [
    add('sheets', { id: 'sheet', name: 'Façade', shows: { kind: 'unknown' } }),
    add('levels', { id: 'L0', name: 'RDC', elevation: unknown }),
    add('levels', { id: 'L1', name: 'R+1', elevation: unknown }),
    height('h', 2.95),
  ])
  expect(questions(project).map(({ id, candidates }) => [id, candidates])).toEqual([['missing:levels:L0', []], ['missing:levels:L1', []]])
  const placed = after(project, [answer('missing:levels:L0', 0)])
  // A height between two levels does not say which one is above. Here nothing else does.
  expect(questions(placed)).toMatchObject([{ id: 'missing:levels:L1', candidates: [{ value: -2.95 }, { value: 2.95 }] }])
  expect(refusal(project, [set('L0', ['elevation'], written(0, 'nothing'), 'levels')])).toContain("n'existe pas")
})

test('a question that is answered is asked no more, also when two are answered at once', () => {
  const project = after(building(2), [set('L1', ['elevation'], unknown, 'levels'), set('L2', ['elevation'], unknown, 'levels')])
  const asked = (one: Project) => questions(one).filter(({ id }) => id.startsWith('missing:levels:')).map(({ id }) => id)
  expect(asked(project)).toHaveLength(2)
  const [one, other] = asked(project) as [string, string]
  expect(asked(after(project, [{ do: 'answer', question: one, value: 3 }]))).toEqual([other])
  const both: Command[] = [{ do: 'answer', question: one, value: 3 }, { do: 'answer', question: other, value: 3 }]
  expect(asked(after(project, both))).toEqual([])
  expect(refusal(project, [both[0]!, both[0]!])).toContain("n'existe plus")
})
