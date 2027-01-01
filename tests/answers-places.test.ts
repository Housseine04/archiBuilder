import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test } from 'vitest'
import { Answers } from '../src/app/answers/answers'
import { titleOf } from '../src/app/answers/facts'
import { withGround } from '../src/app/answers/ground'
import { arrange, beside, countOf, following, partOf } from '../src/app/answers/order'
import { placer, placeText } from '../src/app/answers/places'
import type { Command, Project, Question } from '../src/core'
import { analyse } from '../src/project'
import { sampleVilla } from '../src/samples/villa'
import { landOf, quiet } from './answers-sample'
import { add, after, building as bare, given, set, unknown } from './core-sample'
import { between, disputed, edge, face, height, length, shown } from './disputed-building'

/** With the way to measure its areas, which is asked as soon as there are rooms. */
const building = (storeys: number) => after(bare(storeys), [{ do: 'settings', field: ['areaRule'], to: 'finished-faces' }])
const arranged = (project: Project) => {
  const { questions, rooms } = analyse(project)
  return arrange(project, rooms, questions)
}
const placesOf = (commands: Command[], project = quiet()) => {
  const changed = after(project, commands)
  const { questions, rooms } = analyse(changed)
  const place = placer(changed, rooms)
  return questions.map((question) => placeText(place(question)))
}
const later = (question: Question): Command => ({ do: 'answer', question: question.id, value: 'later' })

describe('where a question is asked', () => {
  test('in the façade that shows the window, and in a room beside an inner door', () => {
    expect(placesOf([set('window0', ['sill'], unknown)])).toEqual(['RDC · Façade sud'])
    // The partition has the bedroom on one side and the living room on the other: the door is asked in one of them.
    expect(placesOf([set('door1', ['width'], unknown)])).toEqual(['R+1 · Chambre'])
  })

  test('in the room, for a length from a façade to a partition', () => {
    expect(placesOf([length('r', 4.05, face('west0', 'path'), face('partition0', 'left'))])).toEqual(['RDC · Chambre'])
  })

  test('in the whole building, for its levels, its common values and what its walls are made of', () => {
    expect(placesOf([set('L3', ['elevation'], unknown, 'levels')])).toEqual(['Niveaux'])
    expect(placesOf([height('h', 3.2, 'L2', 'L3')])).toEqual(['Niveaux'])
    expect(placesOf([set('insulation', ['value'], unknown, 'globals')])).toEqual(['Valeurs communes'])
    expect(placesOf([set('floor', ['layers', 0, 'thickness'], unknown, 'assemblies')])).toEqual(['Compositions'])
    expect(placesOf([{ do: 'settings', field: ['groundLevel'], to: between(-0.15, -0.3) }])).toEqual(['Terrain'])
    // The same windows on two storeys are asked once.
    expect(placesOf([set('window1', ['sill'], unknown), set('window2', ['sill'], unknown)])).toEqual(['Plusieurs étages'])
  })
})

describe('the order of the questions', () => {
  test('what blocks a drawing comes first, then the choices, and last what was put off', () => {
    const project = disputed()
    const { parts, order } = arranged(project)
    const names = order.map(partOf)
    expect(names).toEqual([...names].sort((a, b) => ['blocking', 'open', 'later'].indexOf(a) - ['blocking', 'open', 'later'].indexOf(b)))
    // A sill, a number of risers, a coping, the ground and its gate have no value at all: 5. The others show one of their figures meanwhile.
    expect(countOf(parts.blocking)).toBe(5)
    expect(countOf(parts.open)).toBe(order.length - 5)

    const put = arranged(after(project, [later(order[0]!)]))
    expect(countOf(put.parts.blocking)).toBe(4)
    expect(put.order.at(-1)).toMatchObject({ id: order[0]!.id, isLater: true })
  })

  test('goes from the whole building to its storeys, one place after the other', () => {
    const { parts } = arranged(disputed())
    const titles = parts.open.map(({ place }) => place.title)
    expect(titles.filter((title, i) => title !== titles[i - 1])).toEqual(['Tout le bâtiment', 'RDC', 'R+1', 'R+2'])
    const keys = parts.open.map(({ place }) => place.key)
    expect(new Set(keys).size).toBe(keys.length)
  })

  test('after an answer, the next question stands in the same place, and what an answer raised comes before the rest', () => {
    const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((id) => ({ id })) as Question[]
    const [raised, waiting] = [{ id: 'raised' }, { id: 'waiting', isLater: true }] as Question[]
    expect(following([a!, b!, c!, d!], 'b', [a!, c!, d!])).toBe('c')
    expect(following([a!, b!, c!], 'b', [a!, raised!, c!])).toBe('raised')
    // The last one goes back to the first that is left, and not to what was put off.
    expect(following([a!, b!, waiting!], 'b', [a!, waiting!])).toBe('a')
    expect(following([a!, waiting!], 'a', [waiting!])).toBeNull()
    // « Je ne sais pas » puts the question at the end, and the next one comes.
    expect(following([a!, b!, c!], 'a', [b!, c!, { ...a!, isLater: true }])).toBe('b')
    expect(following([a!], 'a', [])).toBeNull()
    // One goes round what waits only once.
    const other = { id: 'other', isLater: true } as Question
    expect(following([waiting!, other], 'waiting', [waiting!, other])).toBe('other')
    expect(following([waiting!, other], 'other', [waiting!, other])).toBeNull()
  })

  test('the arrows go round without answering', () => {
    const order = ['a', 'b', 'c'].map((id) => ({ id })) as Question[]
    expect([beside(order, 'a', 1), beside(order, 'c', 1), beside(order, 'a', -1)]).toEqual(['b', 'a', 'c'])
    expect(beside(order.slice(0, 1), 'a', 1)).toBeNull()
  })
})

describe('the names of the questions', () => {
  test('say what is asked in a few words', () => {
    const project = after(quiet(), [
      set('door0', ['width'], shown(0.9, 0.83)), set('insulation', ['value'], unknown, 'globals'), height('h', 3.2, 'L2', 'L3'),
      length('w', 1.6, edge('window1', 'start'), edge('window1', 'end')),
    ])
    expect(analyse(project).questions.map((question) => titleOf(project, question)).sort()).toEqual([
      'Hauteur entre « R+2 » et « Toiture »', 'Largeur de la fenêtre « F1 »', 'Largeur de la porte « P0 »', "Épaisseur de l'isolant",
    ])
  })

  test('are short for every question of a building full of them', () => {
    const project = disputed()
    for (const question of analyse(project).questions) {
      expect(titleOf(project, question)).not.toBe(question.text)
      expect(titleOf(project, question).length).toBeLessThan(75)
    }
  })
})

describe('the questions of the ground', () => {
  const asked = { text: '…', candidates: [] }
  const project = after(building(1), [landOf([{ id: 'gate', kind: 'point', at: [-10, 0], height: { above: 'sea', value: unknown } }])])
  const own = analyse(project).questions

  test('are asked once when the building asks the same', () => {
    expect(own.map(({ id }) => id).sort()).toEqual(['ground:gate:height', 'ground:zero'])
    const both = withGround(project, own, [{ ...asked, id: 'ground:gate:height', in: { mark: 'gate', field: 'height' } }, { ...asked, id: 'ground:zero', in: 'zero' }])
    expect(both).toEqual(own)
  })

  test('with figures on the sheets, the building keeps what it found', () => {
    const found = after(project, [add('sheets', { id: 'plan', name: 'Plan', shows: { kind: 'unknown' } }), add('sheets', { id: 'section', name: 'Coupe', shows: { kind: 'unknown' } }), { do: 'settings', field: ['ground', 'marks', 0, 'height', 'value'], to: between(101, 102) }])
    const questions = analyse(found).questions
    expect(withGround(found, questions, [{ ...asked, id: 'ground:gate:height', in: { mark: 'gate', field: 'height' } }])).toEqual(questions)
  })

  test('the altitude of a building on a relief is added where the project keeps it', () => {
    expect(withGround(project, [], [{ ...asked, id: 'ground:zero', in: 'zero' }])).toMatchObject([{ id: 'ground:zero', kind: 'missing', setting: ['ground', 'zero'] }])
  })
})

/** What is written on the screen, with plain spaces. */
const textOf = (html: string) => html.replace(/<svg.*?<\/svg>/gs, '').replace(/<[^>]+>/g, '|').replace(/\|+/g, '|').replaceAll('&#x27;', "'").replace(/[\u00a0\u202f]/g, ' ')
const screen = (project: Project) => {
  const { questions, warnings, rooms } = analyse(project)
  return textOf(renderToStaticMarkup(createElement(Answers, { project, questions, warnings, rooms, run: () => null, onUndo() {}, onShow() {} })))
}

describe('the list', () => {
  test('counts in large only what blocks a drawing', () => {
    const text = screen(after(quiet(), [set('window0', ['sill'], unknown), set('door0', ['width'], shown(0.9, 0.83)), height('h', 3.2, 'L2', 'L3')]))
    expect(text).toContain("|1|question bloque un dessin ou la 3D.|Les 3 autres sont des choix, sans urgence.|")
    expect(text).toContain("|RDC · Façade sud|Hauteur d'allège de la fenêtre « F0 »|à donner|")
    expect(text).toContain('|RDC · Chambre|Largeur de la porte « P0 »|0,83 m ou 0,90 m|')
    expect(text).toContain('|Répondre une à une|')
  })

  test('says what the drawings at scale wait for, and then that nothing is left', () => {
    expect(screen(building(1))).toMatch(/\|Il reste un choix, sans urgence\.\|À choisir\|1\|Comment présenter les dessins à l'échelle \?\|.*\|Compléter les réglages\|$/)
    const { sheetFormat, titleBlock, scales, planCut } = sampleVilla().settings
    const ready = after(building(1), Object.entries({ sheetFormat, titleBlock, scales, planCut }).map(([field, to]): Command => ({ do: 'settings', field: [field], to })))
    expect(screen(ready)).toMatch(/^\|Aucune question\.\|$/)
  })

  test('asks how the areas are measured, as long as the rooms have none for this reason', () => {
    const project = bare(1)
    expect(screen(project)).toContain('|Il reste 2 choix, sans urgence.|À choisir|2|Surfaces|Mesure des surfaces|à choisir|')
    const [question, ...others] = analyse(project).questions
    expect(others).toEqual([])
    expect(question).toMatchObject({ text: 'Entre quelles faces des murs les surfaces des pièces sont-elles mesurées ?', kind: 'choice', candidates: [{ value: 1, label: 'Aux faces finies' }, { value: 2, label: 'Au gros œuvre' }] })
    const answered = after(project, [{ do: 'answer', question: question!.id, value: 2 }])
    expect(answered.settings.areaRule).toBe('structure-faces')
    expect(analyse(answered).questions).toEqual([])
    expect([...analyse(answered).rooms.values()].every(({ area }) => area !== null)).toBe(true)
  })

  test('with many questions, only the storeys are seen', () => {
    const storeys = 15
    const sheets = ['plan', 'section'].map((id) => add('sheets', { id, name: id, shows: { kind: 'unknown' } }))
    const project = after(building(storeys), [...sheets, ...Array.from({ length: storeys }, (_, i) => [
      ...['door', 'window'].map((id) => set(`${id}${i}`, ['position'], unknown)),
      ...[1, 3, 5].map((at, k) => add('elements', { id: `more${k}${i}`, type: 'opening', storey: `S${i}`, name: `H${k}.${i}`, wall: `east${i}`, kind: 'window', position: given(at), width: shown(1, 1.05 + k / 10 + i / 1000), sill: shown(1, 1.05 + k / 10 + i / 1000), height: shown(1, 1.05 + k / 10 + i / 1000) })),
    ]).flat()])
    const { questions } = analyse(project)
    // 2 places and 3 × 3 sizes on each of 15 storeys: 165.
    expect(questions).toHaveLength(165)
    const text = screen(project)
    expect(text).toContain('|30|questions bloquent un dessin ou la 3D.|Les 136 autres sont des choix, sans urgence.|')
    expect(text).toContain('|Pour dessiner|30|RDC|2|R+1|2|')
    expect(text).not.toContain('« H0.0 »')
  }, 30_000)
})
