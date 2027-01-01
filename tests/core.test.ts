import { describe, expect, test } from 'vitest'
import { apply, emptyProject, heightOf, questions, resolve, warnings } from '../src/core'
import type { Command, Element, Opening, Project, Stair, Wall } from '../src/core'
import { add, after, building, done, given, measured, refusal, set, unknown, written } from './core-sample'

const wallOf = (project: Project, id: string) => project.elements[id] as Wall
const openingOf = (project: Project, id: string) => project.elements[id] as Opening

describe('a new project', () => {
  const project = emptyProject('p', 'Essai')

  test('has the limits that decide when to ask, and no value or drawing choice', () => {
    expect(project.settings).toEqual({
      north: { status: 'unknown' }, location: null, areaRule: null, sheetFormat: null, planCut: null, titleBlock: null,
      scales: { plan: null, section: null, elevation: null },
      tolerance: { length: 0.1, ratio: 0.02, uncertain: 0.05, area: 0.05 },
    })
  })

  test('asks nothing and warns of nothing while it is empty', () => {
    expect(questions(project)).toEqual([])
    expect(warnings(project)).toEqual([])
  })
})

describe('reading values', () => {
  const project = building()

  test('a value that follows a global value has its number', () => {
    expect(resolve(project, openingOf(project, 'door0').height)).toBe(2.1)
  })

  test('the top of a wall is the next level plus its offset: 3,05 - 0,20 = 2,85 m', () => {
    expect(heightOf(project, wallOf(project, 'south0').top)).toBeCloseTo(2.85, 9)
  })

  test('an unknown part leaves the whole height unknown', () => {
    const open = after(project, [set('under-slab', ['value'], unknown, 'globals')])
    expect(heightOf(open, wallOf(open, 'south0').top)).toBeUndefined()
    expect(heightOf(open, wallOf(open, 'south0').base)).toBe(0)
  })
})

describe('a group of commands', () => {
  test('is applied completely or not at all, and never changes the project it was given', () => {
    const project = building()
    const copy = structuredClone(project)
    const result = apply(project, [set('window0', ['width'], given(2)), set('window0', ['width'], given(-1))], 'architect')
    expect(result).toEqual({ ok: false, index: 1, reason: 'Largeur : il faut une valeur supérieure à zéro.' })
    done(project, [set('window0', ['width'], given(2)), { do: 'remove', from: 'elements', id: 'south1' }, { do: 'move', ids: ['east0'], by: [1, 0] }])
    expect(project).toEqual(copy)
  })

  test('sees the commands before it, so a wall and its window can arrive together', () => {
    const project = after(building(), [
      add('elements', { ...wallOf(building(), 'south0'), id: 'extra' }),
      add('elements', { ...openingOf(building(), 'window0'), id: 'extra-window', wall: 'extra' }),
    ])
    expect(openingOf(project, 'extra-window').wall).toBe('extra')
  })

  test('does not keep a link to the data it received', () => {
    const entry = { id: 'x', name: 'Niveau x', elevation: given(12) }
    const project = after(building(), [add('levels', entry)])
    entry.name = 'changed later'
    expect(project.levels.x?.name).toBe('Niveau x')
  })
})

describe('what is refused', () => {
  const project = building()
  const window = openingOf(project, 'window0')
  test.each<[string, Command, string]>([
    ['an id used twice', add('levels', { id: 'L0', name: 'Encore', elevation: unknown }), "L'identifiant « L0 » est déjà utilisé."],
    ['an unknown entry', set('nothing', ['width'], given(1)), "L'élément « nothing » n'existe pas."],
    ['an opening on a missing wall', add('elements', { ...window, id: 'w', wall: 'nothing' }), "Le mur « nothing » n'existe pas."],
    ['an opening on something else than a wall', add('elements', { ...window, id: 'w', wall: 'slab0' }), 'il faut un mur'],
    ['an opening on another storey than its wall', add('elements', { ...window, id: 'w', storey: 'S1' }), 'même étage'],
    ['a missing composition', set('south0', ['assembly'], 'nothing'), "La composition « nothing » n'existe pas."],
    ['a missing level', set('south0', ['base', 'level'], 'nothing'), "Le niveau « nothing » n'existe pas."],
    ['a missing storey', set('south0', ['storey'], 'nothing'), "L'étage « nothing » n'existe pas."],
    ['a missing global value', set('window0', ['width'], { global: 'nothing' }), "La valeur globale « nothing » n'existe pas."],
    ['a value read on a missing sheet', set('window0', ['width'], written(1.2, 'nothing')), "La feuille « nothing » n'existe pas."],
    ['a number that is not one', set('window0', ['width'], given(Number.NaN)), 'Valeur : il faut un nombre.'],
    ['an infinite number', set('L1', ['elevation'], given(Infinity), 'levels'), 'il faut un nombre'],
    ['a layer without thickness', set('floor', ['layers', 0, 'thickness'], given(0), 'assemblies'), 'Épaisseur : il faut une valeur supérieure à zéro.'],
    ['half a riser', add('elements', stair({ risers: given(16.5) })), 'nombre entier'],
    ['a plain number in place of a value with its origin', set('window0', ['width'], 1.2), 'il faut un objet'],
    ['a field that does not exist', set('window0', ['colour'], 'red'), 'champ inconnu'],
    ['a missing field', set('window0', ['kind'], undefined), 'champ obligatoire'],
    ['a wall of one point', set('south0', ['path'], { points: [[0, 0]] }), 'au moins 2 points'],
    ['a wall that does not advance', set('south0', ['path'], { points: [[0, 0], [0, 0]] }), 'confondus'],
    ['a slab of two points', set('slab0', ['outline'], { points: [[0, 0], [1, 0]] }), 'au moins 3 points'],
    ['a composition without layers', set('floor', ['layers'], [], 'assemblies'), 'au moins une couche'],
    ['a global value in degrees for a width', set('window0', ['width'], { global: 'angle' }), 'unité'],
    ['a global value that would make a thickness negative', set('insulation', ['value'], given(-0.1), 'globals'), 'supérieure à zéro'],
    ['moving a window without its wall', { do: 'move', ids: ['window0'], by: [1, 0] }, 'position sur le mur'],
    ['an unknown answer', { do: 'answer', question: 'nothing', value: 1 }, "n'existe plus"],
    ['accepting a value already confirmed', { do: 'accept', values: [{ in: 'elements', id: 'window0', field: ['width'] }] }, 'pas de valeur proposée'],
    ['an empty name', { do: 'rename', name: ' ' }, 'texte non vide'],
    ['an id that contains a separator', add('levels', { id: 'a:b', name: 'x', elevation: unknown }), 'identifiant non valable'],
    ['a slab whose sides cross', set('slab0', ['outline'], { points: [[0, 0], [10, 8], [10, 0], [0, 8]] }), 'il se croise lui-même'],
    ['a slab in one line', set('slab0', ['outline'], { points: [[0, 0], [5, 0], [10, 0]] }), "il n'entoure aucune surface"],
    ['a slab of two points whose sides are declared straight', set('slab0', ['outline'], { points: [[0, 0], [1, 0]], bulges: { 0: 0 } }), 'au moins 3 points'],
    ['a move without end', { do: 'move', ids: ['south0'], by: [Number.MAX_VALUE * 2, 0] }, 'coordonnées'],
    ['a move so far that the points of a wall merge', { do: 'move', ids: ['south0'], by: [1e300, 0] }, 'entre −1 000 et 1 000 m'],
    ['a scale of zero', { do: 'settings', field: ['scales', 'plan'], to: 0 }, 'supérieure à zéro'],
  ])('%s', (_name, command, reason) => {
    const base = after(project, [add('globals', { id: 'angle', name: 'Pente', unit: 'deg', value: given(35) })])
    expect(refusal(base, [command])).toContain(reason)
  })

  test('a total that has itself among its parts, or among the parts of its parts', () => {
    const chain = (id: string, ...parts: string[]) => add('dimensions', { id, sheet: 'sheet', value: 5, measures: { kind: 'chain', parts } })
    const length = add('dimensions', { id: 'length', sheet: 'sheet', value: 5, measures: { kind: 'length', label: 'x' } })
    const two = after(project, [length, chain('a', 'length'), chain('b', 'a')])
    expect(refusal(two, [set('a', ['measures', 'parts'], ['a'], 'dimensions')])).toContain('ne peut pas se citer')
    expect(refusal(two, [set('a', ['measures', 'parts'], ['b'], 'dimensions')])).toContain("ne peut pas faire partie d'elle-même")
  })

  test.each(['id', 'type', '__proto__', 'constructor', 'prototype'])('changing the field %s', (field) => {
    expect(refusal(project, [set('south0', [field], 'x')])).toBe(`Le champ « ${field} » ne peut pas être modifié.`)
    expect(refusal(project, [set('south0', ['base', field], 'x')])).toBe(`Le champ « ${field} » ne peut pas être modifié.`)
    expect(refusal(project, [{ do: 'settings', field: [field], to: 'x' }])).toBe(`Le champ « ${field} » ne peut pas être modifié.`)
  })

  test('an entry that carries a prototype, or whose id is one', () => {
    const entry = JSON.parse('{"id":"x","name":"x","elevation":{"status":"unknown"},"__proto__":{"a":1}}')
    expect(refusal(project, [add('levels', entry)])).toContain('champ inconnu')
    expect(refusal(project, [add('levels', { id: '__proto__', name: 'x', elevation: unknown })])).toContain('identifiant non valable')
    expect(refusal(project, [set('toString', ['name'], 'x', 'levels')])).toContain("n'existe pas")
  })

  test('data that is not a command at all, without failing', () => {
    const junk = [null, 3, 'add', [], {}, { do: 'toString' }, { do: 'add' }, { do: 'add', to: 'settled', entry: {} }, { do: 'add', to: 'elements', entry: null },
      { do: 'set', in: 'elements', id: 'south0', field: [], to: {} }, { do: 'set', in: 'elements', id: 'south0', field: [{}], to: 1 },
      { do: 'move', ids: 'south0', by: [1, 2] }, { do: 'move', ids: ['south0'], by: [1] }, { do: 'copy-storey', from: 'S0', to: 'S1', ids: null },
      { do: 'accept', values: [{ in: 'elements', id: 'south0' }] }, { do: 'answer', question: 'x', value: 'maybe' }]
    for (const command of junk) expect(apply(project, [command as unknown as Command], 'architect')).toMatchObject({ ok: false, index: 0 })
  })

  test('removing what is still used, naming who uses it', () => {
    expect(refusal(project, [{ do: 'remove', from: 'assemblies', id: 'light' }]))
      .toBe('La composition « Cloison » ne peut pas être supprimée : le mur « partition 0 », le mur « partition 1 » et le mur « partition 2 » l\'utilisent.')
    expect(refusal(project, [{ do: 'remove', from: 'levels', id: 'L2' }])).toContain("l'étage « R+2 »")
    expect(refusal(project, [{ do: 'remove', from: 'globals', id: 'insulation' }])).toContain('la composition « Mur de façade » l\'utilise')
    const read = after(project, [set('window0', ['width'], written(1.4))])
    expect(refusal(read, [{ do: 'remove', from: 'sheets', id: 'sheet' }])).toContain('la fenêtre « F0 »')
  })

})

describe('changing the building', () => {
  test('removing a wall removes its openings and nothing else', () => {
    const before = building()
    const project = after(before, [{ do: 'remove', from: 'elements', id: 'south0' }])
    const gone = Object.keys(before.elements).filter((id) => !(id in project.elements))
    expect(gone.sort()).toEqual(['south0', 'window0'])
  })

  test('an optional field is removed by an empty value', () => {
    const finished = after(building(), [set('south0', ['finish'], 'brick')])
    expect(wallOf(finished, 'south0').finish).toBe('brick')
    expect(wallOf(after(finished, [set('south0', ['finish'], null)]), 'south0')).not.toHaveProperty('finish')
  })

  test('an element can leave its global value and return to it', () => {
    const own = after(building(), [set('door0', ['height'], given(2.3))])
    expect(resolve(own, openingOf(own, 'door0').height)).toBe(2.3)
    const back = after(own, [set('door0', ['height'], { global: 'door-height' }), set('door-height', ['value'], given(2.15), 'globals')])
    expect(resolve(back, openingOf(back, 'door0').height)).toBe(2.15)
  })

  test('moving elements moves every point, and openings follow their wall', () => {
    const project = after(building(), [{ do: 'move', ids: ['partition0', 'door0', 'slab0', 'living0'], by: [0.1, 0.2] }])
    expect(wallOf(project, 'partition0').path.points).toEqual([[4.1, 0.2], [4.1, 8.2]])
    expect(project.elements.slab0).toMatchObject({ outline: { points: [[0.1, 0.2], [10.1, 0.2], [10.1, 8.2], [0.1, 8.2]] } })
    expect(project.elements.living0).toMatchObject({ at: [7.1, 4.2] })
    expect(project.elements.door0).toEqual(building().elements.door0)
  })

  test('a wall that changes storey takes its openings with it', () => {
    expect(after(building(), [set('south0', ['storey'], 'S1')]).elements.window0?.storey).toBe('S1')
  })

  test('settings and name', () => {
    const project = after(building(), [
      { do: 'rename', name: 'Autre nom' },
      { do: 'settings', field: ['scales', 'plan'], to: 50 },
      { do: 'settings', field: ['areaRule'], to: 'finished-faces' },
      { do: 'settings', field: ['north'], to: given(75) },
    ])
    expect(project).toMatchObject({ name: 'Autre nom', settings: { scales: { plan: 50, section: null }, areaRule: 'finished-faces', north: { value: 75 } } })
    expect(after(project, [{ do: 'settings', field: ['areaRule'], to: null }]).settings.areaRule).toBeNull()
  })
})

describe('copying a storey', () => {
  const ids = (project: Project, storey: string, suffix: string) => Object.fromEntries(
    Object.values(project.elements).filter((element) => element.storey === storey).map(({ id }) => [id, `${id}${suffix}`]))
  const withoutTop = after(building(), Object.values(building().elements)
    .filter((element: Element) => element.storey === 'S2' && element.type !== 'opening')
    .map(({ id }) => ({ do: 'remove', from: 'elements', id })))

  test('puts the same elements one level higher', () => {
    const project = after(withoutTop, [{ do: 'copy-storey', from: 'S1', to: 'S2', ids: ids(withoutTop, 'S1', '-copy') }])
    const wall = wallOf(project, 'south1-copy')
    // From R+2 at 6,10 m to the roof at 9,15 m, less 0,20 m: 8,95 m.
    expect(heightOf(project, wall.base)).toBe(6.1)
    expect(heightOf(project, wall.top)).toBeCloseTo(8.95, 9)
    expect(openingOf(project, 'window1-copy')).toMatchObject({ wall: 'south1-copy', storey: 'S2', width: { value: 1.5 } })
  })

  test('does not copy an area printed for the original storey', () => {
    const printed = after(withoutTop, [set('living1', ['printedArea'], { value: 45, origin: { kind: 'written', sheet: 'sheet' } })])
    const project = after(printed, [{ do: 'copy-storey', from: 'S1', to: 'S2', ids: ids(printed, 'S1', '-copy') }])
    expect(project.elements['living1-copy']).not.toHaveProperty('printedArea')
  })

  test('asks for the level that is missing above instead of choosing a height', () => {
    const project = after(emptyProject('p', 'Essai'), [
      add('levels', { id: 'a', name: 'RDC', elevation: given(0) }),
      add('levels', { id: 'b', name: 'R+1', elevation: given(3) }),
      add('storeys', { id: 'A', name: 'RDC', order: 0, level: 'a' }),
      add('storeys', { id: 'B', name: 'R+1', order: 1, level: 'b' }),
      add('elements', { id: 'post', type: 'pillar', storey: 'A', outline: { points: [[0, 0], [0.3, 0], [0.3, 0.3]] }, base: { level: 'a' }, top: { level: 'b' } }),
    ])
    expect(refusal(project, [{ do: 'copy-storey', from: 'A', to: 'B', ids: { post: 'post2' } }]))
      .toBe("Le niveau « R+1 » n'a pas d'équivalent certain pour l'étage copié : ajoutez d'abord ce niveau, ou un étage sur le niveau qui convient.")
  })

  test('a level between two storeys is not taken for the top of the copy', () => {
    // The post is 3 m high. Above R+1, at 3 m, there is a mezzanine at 4.20 m, and a roof at 6 m or at 6.50 m.
    const site = (roof: number) => after(emptyProject('p', 'Essai'), [
      ...([['a', 'RDC', 0], ['b', 'R+1', 3], ['m', 'Mezzanine', 4.2], ['t', 'Toit', roof]] as const).map(([id, name, value]) => add('levels', { id, name, elevation: given(value) })),
      add('storeys', { id: 'A', name: 'RDC', order: 0, level: 'a' }),
      add('storeys', { id: 'B', name: 'R+1', order: 1, level: 'b' }),
      add('elements', { id: 'post', type: 'pillar', storey: 'A', outline: { points: [[0, 0], [0.3, 0], [0.3, 0.3]] }, base: { level: 'a' }, top: { level: 'b' } }),
    ])
    const copy: Command = { do: 'copy-storey', from: 'A', to: 'B', ids: { post: 'post2' } }
    // 3 + 3 = 6 m
    expect(after(site(6), [copy]).elements.post2).toMatchObject({ base: { level: 'b' }, top: { level: 't' } })
    expect(refusal(site(6.5), [copy])).toContain("Le niveau « R+1 » n'a pas d'équivalent certain")
  })

  test('refuses an incomplete or wrong list of new ids', () => {
    const complete = ids(withoutTop, 'S1', '-copy')
    const { door1: _door, ...incomplete } = complete
    const copy = (map: Record<string, string>): Command[] => [{ do: 'copy-storey', from: 'S1', to: 'S2', ids: map }]
    expect(refusal(withoutTop, copy(incomplete))).toBe("Il manque l'identifiant de la copie de la porte « P1 ».")
    expect(refusal(withoutTop, copy({ ...complete, door1: 'door0' }))).toContain('déjà utilisé')
    expect(refusal(withoutTop, copy({ ...complete, door1: 'same', window1: 'same' }))).toContain('même identifiant')
    expect(refusal(withoutTop, copy({ ...complete, door0: 'x' }))).toContain("n'est pas à l'étage")
  })
})

describe('what Claude may write', () => {
  const project = building()
  const claude = (...commands: Command[]) => refusal(project, commands, 'claude')

  test('proposed and unknown values are accepted', () => {
    expect(claude(set('window0', ['width'], written(1.4)), set('window1', ['width'], unknown), set('window2', ['sill'], measured(0.95)))).toBe('accepted')
  })

  test('confirmed values are refused, wherever they are', () => {
    const confirmed = { status: 'confirmed', value: 1.4, origin: { kind: 'written', sheet: 'sheet' } }
    const reason = "seul l'architecte la confirme"
    expect(claude(set('window0', ['width'], confirmed))).toContain(reason)
    expect(claude(set('window0', ['width', 'value'], 1.4))).toContain(reason)
    expect(claude(add('levels', { id: 'x', name: 'x', elevation: confirmed }))).toContain(reason)
    expect(claude(set('facade', ['layers', 0, 'thickness'], confirmed, 'assemblies'))).toContain(reason)
    expect(claude({ do: 'settings', field: ['north'], to: confirmed })).toContain(reason)
  })

  test('nothing can be signed with the name of the architect', () => {
    const signed = { status: 'proposed', value: 1.4, certainty: 1, origin: { kind: 'architect' } }
    expect(claude(set('window0', ['width'], signed))).toContain("au nom de l'architecte")
    expect(claude(set('living0', ['printedArea'], { value: 40, origin: { kind: 'architect' } }))).toContain("au nom de l'architecte")
  })

  test('confirming, answering and deleting a sheet belong to the architect', () => {
    const open = after(project, [set('window0', ['width'], unknown), set('window1', ['width'], written(1.4))])
    const [question] = questions(open)
    expect(refusal(open, [{ do: 'accept', values: [{ in: 'elements', id: 'window1', field: ['width'] }] }], 'claude')).toContain("Seul l'architecte")
    expect(refusal(open, [{ do: 'answer', question: question?.id ?? '', value: 1.2 }], 'claude')).toContain('proposer une valeur')
    expect(refusal(project, [{ do: 'remove', from: 'sheets', id: 'sheet' }], 'claude')).toBe("Seul l'architecte peut supprimer une feuille.")
    expect(refusal(project, [{ do: 'remove', from: 'sheets', id: 'sheet' }])).toBe('accepted')
  })

  test('a value read on a sheet comes with its place, so that the architect can find it', () => {
    const nowhere = (origin: object) => ({ status: 'proposed', value: 1.4, certainty: 0.9, origin: { sheet: 'sheet', ...origin } })
    const reason = "il faut indiquer l'endroit de la feuille où la valeur se trouve"
    expect(claude(set('window0', ['width'], nowhere({ kind: 'written' })))).toContain(reason)
    expect(claude(set('window0', ['width'], nowhere({ kind: 'measured', precision: 0.02 })))).toContain(reason)
    expect(refusal(project, [set('window0', ['width'], nowhere({ kind: 'written' }))])).toBe('accepted')
  })

  test('the figures and areas already read on the sheets stay as they are, even when they disturb', () => {
    const height = add('dimensions', { id: 'h', sheet: 'sheet', value: 3.4, measures: { kind: 'levels', from: 'L0', to: 'L1' } })
    const area = (value: number) => set('living0', ['printedArea'], { value, origin: { kind: 'written', sheet: 'sheet', at: [10, 10] } })
    const read = after(project, [height, area(60)], 'claude')
    // 3.40 m is written and the levels give 3.05 m: the question is for the architect.
    expect(questions(read)).toHaveLength(1)
    const own = (...commands: Command[]) => refusal(read, commands, 'claude')
    expect(own({ do: 'remove', from: 'dimensions', id: 'h' })).toBe("Seul l'architecte peut supprimer une cote lue sur une feuille.")
    expect(own(set('h', ['value'], 3.05, 'dimensions'))).toBe("Seul l'architecte peut corriger une cote déjà lue sur une feuille.")
    expect(own(area(44))).toBe("Seul l'architecte peut corriger une surface déjà lue sur une feuille.")
    expect(refusal(read, [set('h', ['value'], 3.05, 'dimensions'), area(44), { do: 'remove', from: 'dimensions', id: 'h' }])).toBe('accepted')
  })

  test('the sheets and the settings, except the direction of north, belong to the architect', () => {
    const sheet = "Seul l'architecte peut ajouter une feuille ou dire ce qu'elle montre."
    expect(claude(add('sheets', { id: 'other', name: 'Plan', shows: { kind: 'plan', storey: 'S0' } }))).toBe(sheet)
    expect(claude(set('sheet', ['shows'], { kind: 'plan', storey: 'S0' }, 'sheets'))).toBe(sheet)
    // With a tolerance of 10 m, nothing would ever be asked again.
    expect(claude({ do: 'settings', field: ['tolerance', 'length'], to: 10 })).toBe("Seul l'architecte peut changer ce réglage.")
    expect(claude({ do: 'settings', field: ['areaRule'], to: 'finished-faces' })).toBe("Seul l'architecte peut changer ce réglage.")
    expect(claude({ do: 'settings', field: ['north'], to: written(75) })).toBe('accepted')
  })

  test('a confirmed global value is not used by Claude in place of a value it does not know', () => {
    const open = after(project, [set('window0', ['height'], unknown)])
    expect(refusal(open, [set('window0', ['height'], { global: 'door-height' })], 'claude')).toContain("« Hauteur des portes intérieures » est une valeur déjà confirmée")
    expect(refusal(open, [set('window0', ['height'], { global: 'door-height' })])).toBe('accepted')
    // What already follows it can still be changed elsewhere.
    expect(claude(set('door0', ['name'], 'Porte du séjour'))).toBe('accepted')
  })

  test('the rest of an entry stays confirmed when Claude changes one part of it', () => {
    const next = after(project, [set('window0', ['name'], 'Fenêtre séjour'), set('window0', ['sill'], written(1))], 'claude')
    expect(openingOf(next, 'window0')).toMatchObject({ width: given(1.5), sill: { status: 'proposed', value: 1 } })
  })

  test('a storey with values given by the architect is not copied by Claude, a storey read on a sheet is copied as proposed', () => {
    const levels = [add('storeys', { id: 'top', name: 'Combles', order: 3, level: 'L3' })]
    const copy: Command = { do: 'copy-storey', from: 'post-storey', to: 'S1', ids: { rail: 'rail2' } }
    const rail = (height: unknown) => after(project, [
      ...levels,
      add('storeys', { id: 'post-storey', name: 'Entresol', order: 0, level: 'L0' }),
      add('elements', { id: 'rail', type: 'railing', storey: 'post-storey', path: { points: [[0, 0], [2, 0]] }, base: { level: 'L0' }, height, style: 'bars' }),
    ])
    expect(refusal(rail(given(1.1)), [copy], 'claude')).toContain("données par l'architecte")
    const read = { status: 'confirmed', value: 1.1, origin: { kind: 'written', sheet: 'sheet' } }
    expect(after(rail(read), [copy], 'claude').elements.rail2).toMatchObject({ height: { status: 'proposed', value: 1.1 }, base: { level: 'L1' } })
  })
})

test('the architect accepts a proposed value and its origin is kept', () => {
  const read = after(building(), [set('window0', ['width'], written(1.4))], 'claude')
  const project = after(read, [{ do: 'accept', values: [{ in: 'elements', id: 'window0', field: ['width'] }] }])
  expect(openingOf(project, 'window0').width).toEqual({ status: 'confirmed', value: 1.4, origin: { kind: 'written', sheet: 'sheet', at: [120, 80], text: '1.4' } })
})

function stair(changes: Partial<Stair>): { id: string } & Record<string, unknown> {
  return {
    id: 'stair', type: 'stair', storey: 'S0', name: 'E1', path: { points: [[5, 1], [9, 1]] },
    width: given(1), risers: given(17), from: { level: 'L0' }, to: { level: 'L1' }, thickness: given(0.15), ...changes,
  }
}
