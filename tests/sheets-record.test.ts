import { describe, expect, test } from 'vitest'
import type { Opening, Wall } from '../src/core/types'
import { analyse, apply, emptyProject, type Command, type Project } from '../src/project'
<<<<<<< ours
import { measuredOn, notesOn } from '../src/sheets/notes'
import { forgotten, measuredBy, nextLabel, recorded, recut, scaleFrom, withoutSheet, type Figure, type Meaning } from '../src/sheets/record'
=======
import { measuredOn, notesOn, sourcesOf } from '../src/sheets/notes'
import { forgotten, nextLabel, recorded, recut, scaleFrom, withoutSheet, type Figure, type Meaning } from '../src/sheets/record'
>>>>>>> theirs
import { toProject } from '../src/sheets/place'
import type { Corners } from '../src/sheets/types'
import { sampleVilla } from '../src/samples/villa'
import { building } from './core-sample'

function done(project: Project, commands: Command[] | { refused: string }): Project {
  if ('refused' in commands) throw new Error(commands.refused)
  const result = apply(project, commands, 'architect')
  if (!result.ok) throw new Error(result.reason)
  return result.project
}

const refusal = (project: Project, commands: Command[]) => {
  const result = apply(project, commands, 'architect')
  return result.ok ? null : result.reason
}

const known = (value: number) => ({ status: 'confirmed', value, origin: { kind: 'architect' } })
const WHOLE: Corners = [[0, 0], [2000, 0], [2000, 1000], [0, 1000]]

/** Three levels, of which the last has no height yet, and a section on paper of 2000 × 1000 pixels. */
const start = done(emptyProject('p', "Maison d'essai"), [
  { do: 'add', to: 'levels', entry: { id: 'ground', name: 'RDC', elevation: known(0) } },
  { do: 'add', to: 'levels', entry: { id: 'first', name: 'R+1', elevation: known(3) } },
  { do: 'add', to: 'levels', entry: { id: 'roof', name: 'Toiture', elevation: { status: 'unknown' } } },
  { do: 'add', to: 'sheets', entry: { id: 's', name: 'Coupe', shows: { kind: 'unknown' }, size: [2000, 1000], source: { corners: WHOLE, evened: false } } },
])

let count = 0
const figure = (value: number, text: string, ...at: Figure['at']): Figure => ({ id: `d${++count}`, sheet: 's', value, text, at })
const record = (project: Project, one: Figure, meaning: Meaning) => done(project, recorded(project, one, meaning))

describe('figures read on a sheet by hand', () => {
  test('a length keeps its two ends', () => {
    const project = record(start, figure(5, '5,00', [100, 500], [600, 500]), { kind: 'length', label: 'Façade sud' })
    expect(notesOn(project, 's')).toMatchObject([{ kind: 'dimension', at: [[100, 500], [600, 500]], text: '5,00 m', about: 'Façade sud', isMeasured: false }])
  })

  test('a figure that was only tapped has one place', () => {
    const project = record(start, figure(2.9, '2,90', [100, 500]), { kind: 'levels', from: 'ground', to: 'first' })
    expect(notesOn(project, 's')).toMatchObject([{ at: [[100, 500]], about: 'Hauteur entre RDC et R+1' }])
  })

  test('a height that disagrees is kept as written, and the app asks which one is right', () => {
    const project = record(start, figure(2.8, '2,80', [100, 500]), { kind: 'levels', from: 'ground', to: 'first' })
    // The levels give 3,00 − 0,00 = 3,00. The sheet says 2,80, and the limit is 0,10.
    expect(Object.values(project.dimensions).map(({ value }) => value)).toEqual([2.8])
    const [question] = analyse(project).questions
    expect(question!.text).toContain('2,80 m')
    expect(question!.text).toContain('3,00 m')
  })

  test('a total that is not the sum of its parts becomes a question', () => {
    let project = start
    const parts = [2.5, 1.2].map((value) => {
      const one = figure(value, '', [0, 0], [1, 1])
      project = record(project, one, { kind: 'length', label: nextLabel(project) })
      return one.id
    })
    expect(notesOn(project, 's').map(({ about }) => about)).toEqual(['Cote 1', 'Cote 2'])
    const right = record(project, figure(3.7, '3,70', [0, 900]), { kind: 'total', parts })
    expect(analyse(right).questions.some(({ id }) => id.startsWith('chain:'))).toBe(false)
    // 2,50 + 1,20 = 3,70, and the sheet says 4,00.
    const wrong = record(project, figure(4, '4,00', [0, 900]), { kind: 'total', parts })
    expect(analyse(wrong).questions.some(({ id }) => id.startsWith('chain:'))).toBe(true)
  })

  test('the height of a level that has none comes from the sheet', () => {
    const project = record(start, figure(6.1, '+6,10', [900, 40]), { kind: 'level', level: 'roof' })
    expect(project.levels.roof!.elevation).toEqual({ status: 'confirmed', value: 6.1, origin: { kind: 'written', sheet: 's', at: [900, 40], text: '+6,10' } })
    expect(notesOn(project, 's')).toMatchObject([{ kind: 'value', text: '6,10 m', about: 'Toiture, hauteur du niveau' }])
  })

  test('the height of a level that has one is kept beside it', () => {
    const project = record(start, figure(3.4, '+3,40', [900, 40]), { kind: 'level', level: 'first' })
    expect(project.levels.first!.elevation).toEqual(known(3))
    expect(analyse(project).questions[0]!.text).toContain('3,40 m')
  })

  test('a printed area is compared with the calculated one', () => {
    const villa = done(sampleVilla(), [{ do: 'add', to: 'sheets', entry: { id: 's', name: 'Plan', shows: { kind: 'unknown' } } }])
    const room = Object.values(villa.elements).find((element) => element.type === 'room' && !element.printedArea && analyse(villa).rooms.get(element.id)?.area)!
    const printed = record(villa, figure(99, '99,00', [10, 20]), { kind: 'area', room: room.id })
    expect(notesOn(printed, 's')).toMatchObject([{ kind: 'area', text: '99,00 m²', about: room.name, at: [[10, 20]] }])
    expect(analyse(printed).questions.length).toBe(analyse(villa).questions.length + 1)
  })
})

describe('what a figure of a plan measures', () => {
  /** 10 × 8 m from axis to axis: walls of 0.40 m, a window of 1.50 m at 1.00 m from the corner. The sheet lies on it at one centimetre per pixel, its bottom left corner at (−2, −3). */
  const plan = done(building(1), [{
    do: 'add', to: 'sheets', entry: { id: 's', name: 'Plan', shows: { kind: 'plan', storey: 'S0' }, size: [1600, 1500], placed: { at: [-2, -3], rotation: 0, metresPerPixel: 0.01 } },
  }])
  const window = plan.elements.window0 as Opening
  const from = (plan.elements.south0 as Wall).path.points[0]![0]
  /** In pixels, for a place of the building: 100 pixels per metre, from the top of the sheet at y = 12. */
  const on = (x: number, y: number) => [Math.round((x + 2) * 100), Math.round((12 - y) * 100)] as const
  const [start, end] = [from + 1, from + 1 + 1.5]
  const tieOf = (project: Project, id: string) => {
    const { measures } = project.dimensions[id]!
    return measures.kind === 'length' ? measures.between : undefined
  }

  test('a figure under a window is its width, though the finger missed it by two centimetres', () => {
    expect([window.position, window.width]).toMatchObject([{ value: 1 }, { value: 1.5 }])
    const one = figure(1.5, '1,50', on(start + 0.02, -1), on(end - 0.01, -1))
    expect(measuredBy(plan, one)!.name).toMatch(/^largeur de la fenêtre/)
    const project = record(plan, one, { kind: 'length', label: 'Cote 1' })
    expect(tieOf(project, one.id)).toMatchObject({ from: { kind: 'opening', opening: 'window0', edge: 'start' }, to: { kind: 'opening', opening: 'window0', edge: 'end' }, along: 0, seen: { status: 'proposed' } })
    expect(analyse(project).questions.filter(({ concerns }) => concerns.some(({ id }) => id === one.id))).toEqual([])
  })

  test('once it is known what it measures, a figure that the model does not follow becomes a question', () => {
    const one = figure(1.8, '1,80', on(start, -1), on(end, -1))
    const project = record(plan, one, { kind: 'length', label: 'Cote 1' })
    expect(analyse(project).questions.find(({ concerns }) => concerns.some(({ id }) => id === one.id))!.text).toContain('1,80 m')
  })

  test('the architect can say that it measures something else', () => {
    const one = figure(1.8, '1,80', on(start, -1), on(end, -1))
    expect(tieOf(record(plan, one, { kind: 'length', label: 'Un meuble', between: null }), one.id)).toBeUndefined()
  })

  test('on the sheet, a figure without a name of its own is called after what it measures', () => {
    const one = figure(1.5, '1,50', on(start, -1), on(end, -1))
    const aboutOf = (label: string) => notesOn(record(plan, one, { kind: 'length', label }), 's').find(({ id }) => id === one.id)!.about
    expect(aboutOf('Cote 1')).toMatch(/^Largeur de la fenêtre/)
    expect(aboutOf('Baie du séjour')).toBe('Baie du séjour')
  })

  test('each of two figures found for one value is shown where it was read', () => {
    const read = (value: number, y: number) => ({ value, origin: { kind: 'written', sheet: 's', at: [100, y], text: String(value) }, certainty: 0.5 })
    const project = done(plan, [{ do: 'set', in: 'elements', id: 'window0', field: ['width'], to: { status: 'proposed', ...read(1.5, 100), candidates: [read(1.56, 300)] } }])
    const notes = notesOn(project, 's').filter(({ place }) => place.in === 'elements')
    expect(notes.map(({ text, at }) => [text, at])).toEqual([['1,50 m', [[100, 100]]], ['1,56 m', [[100, 300]]]])
    for (const { about } of notes) expect(about).toMatch(/, largeur$/)
  })

  test('a figure that ends where nothing stands says nothing of the model', () => {
    expect(measuredBy(plan, figure(1, '1,00', on(from + 4.5, 4), on(from + 5.5, 4)))).toBeNull()
  })
})

describe('the scale', () => {
  const given = record(start, figure(5, '5,00', [100, 500], [600, 500]), { kind: 'length', label: 'A' })
  const project = record(given, figure(4, '4,00', [100, 100], [100, 510]), { kind: 'length', label: 'B' })
  const [a, b] = Object.values(project.dimensions) as [Project['dimensions'][string], Project['dimensions'][string]]

  test('comes from the dimension that is trusted, and the others are checked against it', () => {
    expect(measuredOn(project, b)).toBeNull()
    const scaled = done(project, scaleFrom(project, a))
    // 5 m over 500 pixels. The other one is 410 pixels long: 4,10 m, 0,10 more than what is written.
    expect(scaled.sheets.s!.placed!.metresPerPixel).toBeCloseTo(0.01, 9)
    expect(measuredOn(scaled, a)!.difference).toBeCloseTo(0, 9)
    expect(measuredOn(scaled, b)!.length).toBeCloseTo(4.1, 9)
    expect(measuredOn(scaled, b)!.difference).toBeCloseTo(0.1, 9)
  })

  test('other corners move what was noted, and its place in the building stays', () => {
    const scaled = done(project, scaleFrom(project, a))
    // A margin of 100 pixels is cut on the left, and of 50 at the top.
    const next = done(scaled, recut(scaled, 's', { corners: [[100, 50], [2000, 50], [2000, 1000], [100, 1000]], evened: false }, { width: 1900, height: 950 }))
    const moved = next.dimensions[a.id]!
    moved.at!.flat().forEach((value, i) => expect(value).toBeCloseTo([0, 450, 500, 450][i]!, 6))
    const before = toProject(scaled.sheets.s!.placed!, { width: 2000, height: 1000 }, [100, 500])
    const after = toProject(next.sheets.s!.placed!, { width: 1900, height: 950 }, moved.at![0])
    after.forEach((value, i) => expect(value).toBeCloseTo(before[i]!, 6))
    expect(measuredOn(next, moved)!.difference).toBeCloseTo(0, 6)
  })
})

describe('taking away', () => {
  test('a figure', () => {
    const project = record(start, figure(5, '5,00', [0, 0], [1, 1]), { kind: 'length', label: 'A' })
    expect(done(project, forgotten(project, notesOn(project, 's')[0]!.id, 's')).dimensions).toEqual({})
  })

  test('a sheet, with its dimensions and their totals', () => {
    const one = figure(2, '', [0, 0], [1, 1])
    const part = record(start, one, { kind: 'length', label: 'A' })
    const project = record(part, figure(2, '', [0, 5]), { kind: 'total', parts: [one.id] })
    const after = done(project, withoutSheet(project, 's'))
    expect([after.sheets, after.dimensions]).toEqual([{}, {}])
  })

  test('not a sheet from which a height comes, and the core says what uses it', () => {
    const project = record(start, figure(6.1, '+6,10', [900, 40]), { kind: 'level', level: 'roof' })
    expect(refusal(project, withoutSheet(project, 's'))).toBe("La feuille « Coupe » ne peut pas être supprimée : le niveau « Toiture » l'utilise.")
  })
})

describe('what the core accepts of a sheet', () => {
  const set = (field: string, to: unknown): Command[] => [{ do: 'set', in: 'sheets', id: 's', field: [field], to }]
  test('corners that go around it', () => {
    expect(refusal(start, set('source', { corners: [[0, 0], [10, 0], [10, 10], [0, 10]], evened: true }))).toBeNull()
    expect(refusal(start, set('source', { corners: [[0, 0], [10, 10], [10, 0], [0, 10]], evened: true }))).toContain('Les quatre coins ne font pas le tour de la feuille')
    expect(refusal(start, set('source', { corners: [[0, 0], [10, 0], [10, 10]], evened: true }))).toContain('il en faut 4')
  })
  test('a size and a scale above zero', () => {
    expect(refusal(start, set('size', [2000, 0]))).not.toBeNull()
    expect(refusal(start, set('size', [2000]))).toContain('il en faut 2')
    expect(refusal(start, set('placed', { at: [0, 0], rotation: 0, metresPerPixel: 0 }))).not.toBeNull()
  })
})

describe('where a value comes from', () => {
  const read = (value: number, at: [number, number]) => ({ status: 'confirmed', value, origin: { kind: 'written', sheet: 's', at } })
  const wall = (change: object) => done(start, [
    { do: 'add', to: 'storeys', entry: { id: 'g', name: 'RDC', order: 0, level: 'ground' } },
    { do: 'add', to: 'assemblies', entry: { id: 'a', name: 'Mur', layers: [{ name: 'Brique', role: 'structure', thickness: known(0.3) }] } },
    { do: 'add', to: 'elements', entry: { id: 'w', type: 'wall', storey: 'g', path: { points: [[0, 0], [5, 0]] }, assembly: 'a', line: 'left', base: { level: 'ground' }, top: { level: 'first' }, external: true } },
    { do: 'add', to: 'elements', entry: { id: 'o', type: 'opening', storey: 'g', wall: 'w', kind: 'window', position: known(1), width: known(1.2), sill: known(0.9), height: known(1.4), ...change } },
  ])

  test('what was read at one place is one line, and another place another one', () => {
    const project = wall({ width: read(1.2, [300, 400]), height: read(1.4, [300, 400]), sill: read(0.9, [700, 80]) })
    expect(sourcesOf(project, { in: 'elements', id: 'o' })).toEqual([
      { sheet: 's', at: [300, 400], text: 'Largeur 1,20 m, hauteur 1,40 m' }, { sheet: 's', at: [700, 80], text: 'Allège 0,90 m' },
    ])
    expect(sourcesOf(project, { in: 'elements', id: 'o', field: ['sill'] })).toEqual([{ sheet: 's', at: [700, 80], text: 'Allège 0,90 m' }])
    // What the architect typed comes from no sheet.
    expect(sourcesOf(project, { in: 'elements', id: 'w' })).toEqual([])
  })

  test('a shape that was seen has its place without a figure', () => {
    const project = wall({ seen: { status: 'proposed', origin: { kind: 'measured', sheet: 's', at: [50, 60], precision: 0.02 }, certainty: 0.9 } })
    expect(sourcesOf(project, { in: 'elements', id: 'o' })).toEqual([{ sheet: 's', at: [50, 60], text: 'Forme' }])
  })

  test('a height between two levels is where its dimension is written', () => {
    const project = record(start, figure(2.8, '2,80', [100, 500], [100, 700]), { kind: 'levels', from: 'ground', to: 'first' })
    const [question] = analyse(project).questions
    expect(question!.concerns.flatMap((place) => sourcesOf(project, place))).toEqual([{ sheet: 's', at: [100, 500], text: 'Hauteur entre RDC et R+1 2,80 m' }])
  })
})
