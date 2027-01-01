import { describe, expect, test } from 'vitest'
import { createSession, emptyProject, questions } from '../src/core'
import type { Command, Id, Project, Value } from '../src/core'
import { zeroOf } from '../src/core/ground'
import { sizesOf } from '../src/core/opening'
import type { Opening } from '../src/core/types'
import { add, after, building, done, given, refusal, set, unknown, written } from './core-sample'

/** What the format can hold of a real building, and what it refuses. */

const element = (type: string, id: Id, own: Record<string, unknown>): Command => add('elements', { id, type, storey: 'S0', ...own })
const box = (left: number, low: number, right: number, high: number) => ({ points: [[left, low], [right, low], [right, high], [left, high]] })
const read = (value: number, x: number) => ({ value, certainty: 0.8, origin: { kind: 'written', sheet: 'sheet', at: [x, 80], text: String(value) } })

const stair = element('stair', 'stair', {
  path: { points: [[5, 1], [9, 1]] }, width: given(1), risers: given(17), from: { level: 'L0' }, to: { level: 'L1' }, thickness: given(0.15),
})
const railing = element('railing', 'railing', {
  path: { points: [[5, 1.5], [9, 1.5]] }, base: { level: 'L0' }, height: given(0.9), style: 'bars', stair: 'stair',
})

describe('a value for which two sheets give two figures', () => {
  const two = { status: 'unknown', candidates: [read(3.05, 10), read(3.1, 400)] }

  test('stays unknown, keeps both, and takes the one that the architect gives', () => {
    const project = after(building(1), [set('L1', ['elevation'], two, 'levels')], 'claude')
    expect(project.levels.L1!.elevation).toEqual(two)
    const [question] = questions(project)
    expect(question).toMatchObject({ kind: 'missing', candidates: [{ value: 3.05 }, { value: 3.1 }], concerns: expect.arrayContaining([{ in: 'levels', id: 'L1', field: ['elevation'] }]) })
    const answer = (value: number): Command => ({ do: 'answer', question: question!.id, value })
    expect(after(project, [answer(3.1)]).levels.L1!.elevation).toEqual({ status: 'confirmed', value: 3.1, origin: read(3.1, 400).origin })
    expect(after(project, [answer(3.08)]).levels.L1!.elevation).toEqual(given(3.08))
  })

  test('can also be shown with the surest one, and accepting it forgets the other', () => {
    const shown = { status: 'proposed', ...read(1.5, 10), candidates: [read(1.6, 400)] }
    const project = after(building(1), [set('window0', ['width'], shown)], 'claude')
    const accepted = after(project, [{ do: 'accept', values: [{ in: 'elements', id: 'window0', field: ['width'] }] }])
    expect((accepted.elements.window0 as Opening).width).toEqual({ status: 'confirmed', value: 1.5, origin: shown.origin })
  })

  test.each<[string, unknown, string]>([
    ['one that the value cannot have', { status: 'unknown', candidates: [read(0, 10)] }, 'Largeur : il faut une valeur supérieure à zéro.'],
    ['one in the name of the architect', { status: 'unknown', candidates: [{ value: 1, certainty: 1, origin: { kind: 'architect' } }] },
      "Valeurs trouvées : Claude ne peut pas donner une valeur au nom de l'architecte."],
  ])('refuses %s', (_, value, reason) => {
    expect(refusal(building(1), [set('window0', ['width'], value)], 'claude')).toBe(reason)
  })
})

describe('an opening', () => {
  const opening = (own: Record<string, unknown>) => Object.entries(own).map(([field, value]) => set('window0', [field], value))
  const sizes = (project: Project) => sizesOf(project, project.elements.window0 as Opening)

  test('can follow levels: its own sill and height are then no longer asked', () => {
    const project = after(building(1), [
      set('south0', ['base'], { level: 'L0', offset: given(-0.1) }),
      ...opening({ sill: unknown, height: unknown, sillAt: { level: 'L0', offset: given(0.9) }, headAt: { level: 'L1', offset: given(-0.4) } }),
    ])
    // The wall begins at −0,10. 0,90 + 0,10 = 1,00. 3,05 − 0,40 − 0,90 = 1,75.
    expect(sizes(project)).toEqual({ sill: 1, height: 1.75 })
    expect(questions(project)).toEqual([])
    const higher = after(project, [set('L1', ['elevation'], given(3.25), 'levels')])
    expect(sizes(higher)).toEqual({ sill: 1, height: 1.95 })
    expect(questions(after(project, [set('window0', ['headAt'], undefined)])).map(({ text }) => text)).toEqual([
      'Quelle est la hauteur de la fenêtre « F0 », en mètres ?',
    ])
  })

  test('can have unequal panels, a bar across, a sill that comes out and slanted jambs', () => {
    expect(refusal(building(1), opening({
      mullions: [given(0.4), unknown], transoms: [given(1)], ledge: { side: 'right', out: given(0.05), thickness: given(0.04), beside: given(0.05), finish: 'brick' },
      jambs: { start: given(60), end: given(120) },
    }))).toBe('accepted')
  })

  test.each<[Record<string, unknown>, string]>([
    [{ panels: 3, mullions: [given(0.4)] }, "Montants : enlevez d'abord le nombre de vantaux égaux."],
    [{ jambs: { start: given(180) } }, 'Début : il faut un angle entre 0 et 180 degrés.'],
    [{ ledge: { side: 'right', out: given(0.05), thickness: given(0.04), finish: 'gold' } }, "La finition « gold » n'existe pas."],
  ])('refuses %j', (own, reason) => {
    expect(refusal(building(1), opening(own))).toBe(reason)
  })
})

test('what is unknown in them is asked for in words', () => {
  const project = after(building(1), [
    set('south0', ['cap'], { thickness: unknown }), set('window0', ['jambs'], { start: unknown }),
    set('window0', ['headAt'], { level: 'L1', offset: unknown }),
    element('roof', 'roof', { name: 'Maison', outline: box(0, 0, 10, 8), holes: [], assembly: 'floor', top: { level: 'L1' }, slopes: { 0: given(40), 2: given(40) }, openings: [{
      id: 'd', kind: 'dormer', side: 2, position: given(1), up: given(0.5), width: given(2), height: given(1.5), walls: given(0.15), slopes: {},
      window: { position: given(0.4), sill: unknown, width: given(1.2), height: given(1) },
    }] }),
  ])
  expect(questions(project).map(({ text }) => text).sort()).toEqual([
    "Quel est l'angle du premier tableau de la fenêtre « F0 », en degrés ?",
    'Quel est le décalage entre le niveau « Toiture » et le haut de la fenêtre « F0 », en mètres ?',
    "Quelle est l'épaisseur de la couvertine du mur « south 0 », en mètres ?",
    "Quelle est la hauteur d'allège de la fenêtre d'une lucarne du toit « Maison », en mètres ?",
  ])
  const cap = questions(project).find(({ text }) => text.includes('couvertine'))!
  expect(after(project, [{ do: 'answer', question: cap.id, value: 0.03 }]).elements.south0).toMatchObject({ cap: { thickness: given(0.03) } })
})

describe('a railing that follows a stair', () => {
  test('needs a stair, and disappears with it', () => {
    expect(refusal(building(1), [railing])).toBe("L'escalier « stair » n'existe pas.")
    expect(refusal(building(1), [stair, railing, set('railing', ['stair'], 'south0')]))
      .toBe("Le mur « south 0 » n'est pas un escalier : un garde-corps ne peut pas le suivre.")
    const removed = done(after(building(1), [stair, railing]), [{ do: 'remove', from: 'elements', id: 'stair' }])
    expect(removed.project.elements.railing).toBeUndefined()
    expect(removed.changed).toEqual(expect.arrayContaining(['solid:stair', 'solid:railing']))
  })
})

test('the copy of a storey follows its own levels and its own stair', () => {
  const plain = building(3)
  const project = after(plain, [
    ...Object.values(plain.elements).filter(({ storey }) => storey === 'S1').sort((a) => (a.type === 'opening' ? -1 : 1))
      .map(({ id }): Command => ({ do: 'remove', from: 'elements', id })),
    stair, railing,
    set('window0', ['headAt'], { level: 'L1', offset: given(-0.4) }),
    set('south0', ['upper'], { from: { level: 'L1', offset: given(-1) }, assembly: 'light', flush: 'right' }),
  ])
  const ids = Object.fromEntries(Object.values(project.elements).filter(({ storey }) => storey === 'S0').map(({ id }) => [id, `${id}-copy`]))
  const { elements } = after(project, [{ do: 'copy-storey', from: 'S0', to: 'S1', ids }])
  expect(elements['window0-copy']).toMatchObject({ headAt: { level: 'L2' } })
  expect(elements['south0-copy']).toMatchObject({ upper: { from: { level: 'L2' }, assembly: 'light', flush: 'right' } })
  expect(elements['railing-copy']).toMatchObject({ stair: 'stair-copy', base: { level: 'L1' } })
})

test('moving takes the holes of a footing, a limit, and the origin of a corner along', () => {
  const corner = { at: [0, 0], seen: { status: 'proposed', certainty: 0.5, origin: { kind: 'measured', sheet: 'sheet', at: [12, 40], precision: 0.05 } } }
  const project = after(building(1), [
    element('footing', 'footing', { outline: box(0, 0, 10, 8), holes: [box(1, 1, 9, 7)], top: { level: 'L0', offset: given(-0.8) }, depth: given(0.3), extent: 'unknown' }),
    element('limit', 'limit', { path: { points: [[4, 5], [10, 5]] } }),
    set('south0', ['path', 'sources'], [corner]),
    { do: 'move', ids: ['footing', 'limit', 'south0'], by: [0.5, -1] },
  ])
  expect(project.elements.footing).toMatchObject({ outline: box(0.5, -1, 10.5, 7), holes: [box(1.5, 0, 9.5, 6)] })
  expect(project.elements.limit).toMatchObject({ path: { points: [[4.5, 4], [10.5, 4]] } })
  expect(project.elements.south0).toMatchObject({ path: { points: [[0.5, -1], [10.5, -1]], sources: [{ at: [0.5, -1], seen: corner.seen }] } })
  const accepted = after(project, [{ do: 'accept', values: [{ in: 'elements', id: 'south0', field: ['path', 'sources', 0, 'seen'] }] }])
  expect(accepted.elements.south0).toMatchObject({ path: { sources: [{ seen: { status: 'confirmed', origin: corner.seen.origin } }] } })
})

describe('a written length tied to what it measures', () => {
  const inside = { from: { kind: 'wall', wall: 'west0', face: 'left' }, to: { kind: 'wall', wall: 'partition0', face: 'left' } }
  const figure = (between: unknown) => add('dimensions', { id: 'width', sheet: 'sheet', value: 3.75, measures: { kind: 'length', label: 'largeur de la chambre', between } })

  test('stays when what it measures is gone, and can still be corrected', () => {
    const project = after(building(1), [figure(inside), ...['door0', 'partition0'].map((id): Command => ({ do: 'remove', from: 'elements', id }))])
    expect(project.dimensions.width!.measures).toMatchObject({ between: inside })
    expect(refusal(project, [set('width', ['value'], 3.76, 'dimensions')])).toBe('accepted')
  })

  test('can be a total as well, between heights, points, or the ridge of a roof', () => {
    const roof = element('roof', 'roof', { outline: box(0, 0, 10, 8), holes: [], assembly: 'floor', top: { level: 'L1' }, slopes: { 0: given(40), 2: given(40) } })
    const total = (between: unknown) => add('dimensions', { id: 'total', sheet: 'sheet', value: 6, measures: { kind: 'chain', parts: ['width'], between } })
    expect(refusal(building(1), [roof, figure(inside), total({ from: { kind: 'level', level: 'L0' }, to: { kind: 'ridge', element: 'roof' } })])).toBe('accepted')
    expect(refusal(building(1), [figure({ from: { kind: 'point', element: 'slab0', point: 0 }, to: { kind: 'opening', opening: 'window0', edge: 'start' }, along: 0 })])).toBe('accepted')
  })

  test.each<[string, unknown, string]>([
    ['a wall that does not exist', { ...inside, to: { kind: 'wall', wall: 'nowhere', face: 'left' } }, "L'élément « nowhere » n'existe pas."],
    ['the face of a floor', { ...inside, to: { kind: 'wall', wall: 'slab0', face: 'left' } }, "Une cote ne peut pas se mesurer là sur une dalle de l'étage « RDC »."],
    ['a fifth corner of a rectangle', { ...inside, to: { kind: 'point', element: 'slab0', point: 4 } }, "Une cote ne peut pas se mesurer là sur une dalle de l'étage « RDC »."],
    ['the ridge of a wall', { ...inside, to: { kind: 'ridge', element: 'south0' } }, 'Une cote ne peut pas se mesurer là sur le mur « south 0 ».'],
    ['twice the same place', { from: inside.from, to: inside.from }, 'Une cote a deux bouts différents.'],
  ])('cannot measure %s', (_, between, reason) => {
    expect(refusal(building(1), [figure(between)])).toBe(reason)
  })
})

describe('the land', () => {
  const yard = { id: 'yard', kind: 'well', outline: box(2, -2, 5, 0), bottom: { level: 'L0', offset: given(-1.2) }, sides: [{ hold: 'wall', thickness: given(0.2) }, { hold: 'slope', angle: given(45) }, { hold: 'nothing' }, { hold: 'nothing' }] }
  const kerb = { id: 'kerb', kind: 'line', path: { points: [[-10, -10], [20, -10]] }, height: { above: 'zero', value: given(-0.15) }, end: { above: 'sea', value: unknown } }
  const ground = { outline: box(-10, -10, 20, 18), marks: [kerb], digs: [yard] }
  const give = (to: unknown, field: Array<string | number> = ['ground']): Command => ({ do: 'settings', field, to })

  test('is part of the project: each change is one step, and can be taken back', () => {
    const session = createSession(building(1))
    session.run([give(ground)], { author: 'architect', label: 'Terrain' })
    session.run([give(given(-0.3), ['ground', 'marks', 0, 'height', 'value'])], { author: 'architect', label: 'Hauteur du trottoir' })
    expect(session.project.settings.ground!.marks[0]!.height.value).toEqual(given(-0.3))
    session.undo()
    expect(session.project.settings.ground).toEqual(ground)
    session.undo()
    expect(session.project.settings.ground).toBeUndefined()
  })

  test.each<[string, unknown, string]>([
    ['a yard with three sides held for four', { ...ground, digs: [{ ...yard, sides: yard.sides.slice(1) }] }, 'Côtés : il en faut 4, un pour chaque côté du contour.'],
    ['two parts with the same identifier', { ...ground, digs: [{ ...yard, id: 'kerb' }] }, 'Terrain : deux de ses parties ont le même identifiant.'],
    ['a level that does not exist', { ...ground, digs: [{ ...yard, bottom: { level: 'cellar' } }] }, "Le niveau « cellar » n'existe pas."],
    ['a thickness that follows an angle', { ...ground, digs: [{ ...yard, sides: [{ hold: 'wall', thickness: { global: 'angle' } }, ...yard.sides.slice(1)] }] },
      '« Pente » ne convient pas pour le terrain (épaisseur) : son unité ne convient pas.'],
  ])('refuses %s', (_, to, reason) => {
    const project = after(building(1), [add('globals', { id: 'angle', name: 'Pente', unit: 'deg', value: given(30) })])
    expect(refusal(project, [give(to)])).toBe(reason)
  })

  test('keeps the level that a yard is measured from', () => {
    const project = after(building(1), [
      add('levels', { id: 'yard-level', name: 'Cour', elevation: given(-1.2) }), give({ ...ground, digs: [{ ...yard, bottom: { level: 'yard-level' } }] }),
    ])
    expect(refusal(project, [{ do: 'remove', from: 'levels', id: 'yard-level' }])).toBe("Le niveau « Cour » ne peut pas être supprimé : le terrain l'utilise.")
  })

  test('Claude can propose the level of the ground that it reads on a section, and nothing else of the land', () => {
    expect(refusal(building(1), [give(written(-0.15), ['groundLevel'])], 'claude')).toBe('accepted')
    expect(refusal(building(1), [give(given(-0.15), ['groundLevel'])], 'claude')).toContain("seul l'architecte la confirme")
    expect(refusal(building(1), [give(ground)], 'claude')).toBe("Seul l'architecte peut changer ce réglage.")
  })

  test('has one height of level 0,00 above the sea, with or without surroundings', () => {
    const around = (zero: Value) => ({ extract: 'map', at: [0, 0], zero, heights: { storey: unknown, building: unknown, tree: unknown }, corrections: {}, credits: [] })
    const zero = (...commands: Command[]) => zeroOf(after(emptyProject('p', 'Essai'), commands).settings)
    expect(zero()).toEqual(unknown)
    expect(zero(give({ ...ground, digs: [], zero: given(62.4) }))).toEqual(given(62.4))
    expect(zero(give({ ...ground, digs: [], zero: given(62.4) }), give(around(unknown), ['around']))).toEqual(given(62.4))
    expect(zero(give({ ...ground, digs: [], zero: given(62.4) }), give(around(given(63)), ['around']))).toEqual(given(63))
  })
})

test('the choices about areas are the architect\'s, and absent until given', () => {
  const { settings } = emptyProject('p', 'Essai')
  expect([settings.groundLevel, settings.roomStep, settings.stairsInRooms, settings.headroom]).toEqual([undefined, undefined, undefined, undefined])
  const choose = (field: string, to: unknown): Command => ({ do: 'settings', field: [field], to })
  expect(refusal(building(1), [choose('roomStep', given(0.5)), choose('stairsInRooms', false), choose('headroom', given(1.5))])).toBe('accepted')
  expect(refusal(building(1), [choose('roomStep', given(-0.5))])).toBe('Différence de hauteur entre deux pièces : il faut une valeur supérieure à zéro.')
  expect(refusal(building(1), [choose('stairsInRooms', true)], 'claude')).toBe("Seul l'architecte peut changer ce réglage.")
})

test('parapets, floor edges, landings, unexplained layers and voids have their place', () => {
  expect(refusal(building(1), [
    set('south0', ['cap'], { thickness: given(0.02), left: given(0.03), right: unknown, finish: 'brick' }),
    set('slab0', ['edge'], 'brick'),
    set('facade', ['layers', 1, 'role'], 'unknown', 'assemblies'),
    stair, set('stair', ['landings'], [{ at: given(1.9), length: given(1) }]),
    set('living0', ['use'], 'void'),
  ])).toBe('accepted')
  expect(refusal(building(1), [stair, set('stair', ['landings'], [{ at: given(1.9) }])])).toBe('Longueur : champ obligatoire.')
})
