import { describe, expect, test } from 'vitest'
import { sceneOf } from '../src/edit/scene'
import { analyse, area, projectRooms, tables, type Command, type Project } from '../src/project'
import { add, after, given, set, unknown } from './core-sample'
import { at, box, choose, gallery, house, limit, path, railing, room, shell, slab, stair, wall } from './levels-house'

const rounded = (value: number) => Math.round(value * 1e4) / 1e4
/** The areas by the names of the rooms. */
const areas = (project: Project) => Object.fromEntries([...projectRooms(project)].map(([id, shape]) =>
  [project.elements[id]!.name!, shape.area === null ? null : rounded(shape.area)]))
const undecided = (project: Project) => [...new Set([...projectRooms(project).values()].flatMap((shape) => shape.undecided ?? []))]
const warnings = (project: Project) => analyse(project).warnings.map(({ text }) => text)

const whole = slab('ground', box(-0.34, -0.34, 12.34, 6.34), at('zero'))

describe('floors at two heights in one storey', () => {
  /** Inside: 12 × 6 = 72 m². The right half of the floor is higher. */
  const split = (height: number, ...more: Command[]) => house(...shell('wall'),
    slab('left', box(-0.34, -0.34, 6, 6.34), at('zero')), slab('right', box(6, -0.34, 12.34, 6.34), at('zero', height)),
    room('sejour', 'Séjour', [3, 3]), room('bureau', 'Bureau', [9, 3]), ...more)

  test('are one space until the architect says from which height they are two rooms', () => {
    const project = split(1.4)
    expect(areas(project)).toEqual({ Séjour: 72, Bureau: 72 })
    expect(undecided(project)).toEqual(['roomStep'])
    expect(warnings(project)).toContain('La pièce « Bureau » et la pièce « Séjour » sont dans le même espace : sa surface est comptée plusieurs fois.')
  })

  test('are two rooms from the difference that was chosen', () => {
    // 6 × 6 = 36 on each side.
    for (const height of [0.5, 1.4, 1.6]) {
      const project = split(height, choose('roomStep', given(0.5)))
      expect(areas(project), `+${height}`).toEqual({ Séjour: 36, Bureau: 36 })
      expect(undecided(project)).toEqual([])
    }
    expect(areas(split(0.4, choose('roomStep', given(0.5))))).toEqual({ Séjour: 72, Bureau: 72 })
  })

  test('a shower floor 2 cm lower stays a part of its room', () => {
    const shower = (...more: Command[]) => house(...shell('wall'), slab('ground', box(-0.34, -0.34, 12.34, 6.34), at('zero'), { holes: [box(1, 1, 2, 2)] }),
      slab('shower', box(1, 1, 2, 2), at('zero', -0.02)), room('bain', 'Salle de bain', [6, 3]), ...more)
    expect(areas(shower())).toEqual({ 'Salle de bain': 72 })
    expect(undecided(shower())).toEqual([])
    expect(areas(shower(choose('roomStep', given(0.5))))).toEqual({ 'Salle de bain': 72 })
  })
})

describe('a split level made of two storeys', () => {
  const half = (...more: Command[]) => house(
    add('levels', { id: 'middle', name: 'Demi', elevation: given(1.4) }), add('storeys', { id: 'demi', name: 'Demi', order: 1, level: 'middle' }),
    ...shell('left', [0, 6]).filter((_, i) => i !== 1), slab('left', box(-0.34, -0.34, 6, 6.34), at('zero')), room('sejour', 'Séjour', [3, 3]),
    ...shell('right', [6, 12], { storey: 'demi', base: at('middle'), top: at('middle', 2.9) }).filter((_, i) => i !== 3),
    slab('right', box(6, -0.34, 12.34, 6.34), at('middle'), { storey: 'demi' }), room('bureau', 'Bureau', [9, 3], { storey: 'demi' }), ...more)

  test('each half ends at the edge of its floor', () => {
    // 6 × 6 = 36 on each side, without a wall between them.
    expect(areas(half())).toEqual({ Séjour: 36, Bureau: 36 })
  })

  test('a room that looks outside is still open: a wall is missing', () => {
    const project = after(half(), [{ do: 'remove', from: 'elements', id: 'left-west' }])
    expect(areas(project)).toEqual({ Séjour: null, Bureau: 36 })
  })
})

describe('double heights', () => {
  test('the walls of the storey below surround the mezzanine, which ends at the edge of its floor', () => {
    // (12 − 7) × 6 = 30.
    expect(areas(gallery())).toEqual({ Séjour: 72, Mezzanine: 30 })
    expect(warnings(gallery())).toEqual([])
  })

  test('without the height of the cut, nothing tells that these walls pass there', () => {
    expect(areas(gallery(choose('planCut', null)))).toEqual({ Séjour: 72, Mezzanine: null })
  })

  test('a partition upstairs ends against the wall that comes from below', () => {
    // From x = 7 to the face of the partition at 9 − 0,05: 1,95 × 6 = 11,70. On the other side 2,95 × 6 = 17,70.
    const project = gallery(wall('partition', [9, -0.1], [9, 6.1], { storey: 'et', assembly: 'thin', line: 'centre', external: false, base: at('high'), top: at('high', 3) }),
      set('mezzanine', ['at'], [8, 3]), room('bureau', 'Bureau', [11, 3], { storey: 'et' }))
    expect(areas(project)).toEqual({ Séjour: 72, Mezzanine: 11.7, Bureau: 17.7 })
    expect(warnings(project)).toEqual([])
  })

  test('a void is a place with a name and without an area', () => {
    const project = gallery(room('void', 'Vide sur séjour', [3, 3], { storey: 'et', use: 'void' }))
    expect(areas(project)).toEqual({ Séjour: 72, Mezzanine: 30, 'Vide sur séjour': null })
    // 7 × 6 = 42, for its cross and its finishes only.
    expect(rounded(area(projectRooms(project).get('void')!.boundary!))).toBe(42)
    expect(tables(project).rooms.rows.map(({ cells }) => cells)).toEqual([
      ['RDC', 'Séjour', 'Intérieur', 72, ''], ['Étage', 'Mezzanine', 'Intérieur', 30, ''], ['Étage', 'Vide sur séjour', 'Vide', '', ''],
    ])
    expect(warnings(project)).toEqual([])
  })

  test('the hole of a void is not a part of the room around it, and the hole of a stair is', () => {
    const upstairs = (...more: Command[]) => house(...shell('wall', [0, 12], { storey: 'et', base: at('high'), top: at('high', 3) }),
      slab('deck', box(-0.34, -0.34, 12.34, 6.34), at('high'), { storey: 'et', holes: [box(1, 1, 5, 4)] }), room('salon', 'Salon', [9, 3], { storey: 'et' }), ...more)
    expect(areas(upstairs())).toEqual({ Salon: 72 })
    // 72 − 4 × 3 = 60.
    expect(areas(upstairs(room('void', 'Vide', [3, 3], { storey: 'et', use: 'void' })))).toEqual({ Salon: 60, Vide: null })
  })

  test('says it when a large hole without a name counts in a room, and not for the hole of a stair', () => {
    const upstairs = (hole: readonly [number, number, number, number], ...more: Command[]) =>
      house(...shell('wall', [0, 12], { storey: 'et', base: at('high'), top: at('high', 3) }),
        slab('deck', box(-0.34, -0.34, 12.34, 6.34), at('high'), { storey: 'et', holes: [box(...hole)] }), room('salon', 'Salon', [9, 3], { storey: 'et' }), ...more)
    // 4 × 3 = 12, and nothing in it.
    expect(warnings(upstairs([1, 1, 5, 4]))).toEqual(['Une trémie de 12,00 m² compte dans la surface de la pièce « Salon ». Si c\'est un vide, donnez-lui un nom : « Pièce », puis « Vide ».'])
    expect(warnings(upstairs([1, 1, 5, 4], room('void', 'Vide', [3, 3], { storey: 'et', use: 'void' })))).toEqual([])
    // A duct of 0,50 by 1 is not worth a word, nor 4 × 1,20 = 4,80 m² around a stair of 4 × 1.
    expect(warnings(upstairs([1, 1, 1.5, 2]))).toEqual([])
    expect(warnings(upstairs([1, 1, 5, 2.2], stair('stair', path([1.1, 1.6], [5.1, 1.6]), { storey: 'rdc', from: at('zero'), to: at('high') }))).filter((text) => text.includes('trémie'))).toEqual([])
  })

  test('says it when nothing separates a void from a floor', () => {
    const project = house(...shell('wall'), whole, room('salon', 'Salon', [9, 3]), room('void', 'Vide', [3, 3], { use: 'void' }))
    expect(warnings(project)).toEqual(["La pièce « Salon » et la pièce « Vide » sont dans le même espace : rien n'y sépare le vide du plancher."])
  })
})

describe('a limit between two rooms', () => {
  const open = (...more: Command[]) => house(...shell('wall'), whole, room('cuisine', 'Cuisine', [2, 3]), room('sejour', 'Séjour', [9, 3]), ...more)

  test('divides the area', () => {
    // 5 × 6 = 30 and 7 × 6 = 42.
    expect(areas(open(limit('line', [5, 0], [5, 6])))).toEqual({ Cuisine: 30, Séjour: 42 })
    expect(warnings(open(limit('line', [5, 0], [5, 6])))).toEqual([])
  })

  test('goes up to the wall when it stops 8 mm before it, and not from 20 cm', () => {
    expect(areas(open(limit('line', [5, 0.008], [5, 5.992])))).toEqual({ Cuisine: 30, Séjour: 42 })
    expect(areas(open(limit('line', [5, 0.2], [5, 6])))).toEqual({ Cuisine: 72, Séjour: 72 })
  })

  test('two limits make a corner', () => {
    // 5 × 4 = 20, and 72 − 20 = 52.
    expect(areas(open(limit('a', [5, 0], [5, 4]), limit('b', [5, 4], [0, 4])))).toEqual({ Cuisine: 20, Séjour: 52 })
  })

  test('the hand that names a room sees the same place', () => {
    const scene = sceneOf(open(limit('line', [5, 0], [5, 6])), 'rdc')
    expect(rounded(area(scene.spaceAt('interior', [2, 3])!))).toBe(30)
    expect(rounded(area(sceneOf(gallery(), 'et').spaceAt('void', [3, 3])!))).toBe(42)
  })

  test('divides a terrace and a void as well', () => {
    const terrace = [slab('deck', box(0, 6.34, 12, 9.34), at('zero')), limit('line', [4, 6.34], [4, 9.34])]
    // 4 × 3 = 12 and 8 × 3 = 24.
    expect(areas(house(...shell('wall'), ...terrace, room('a', 'Est', [8, 8], { use: 'terrace' }), room('b', 'Ouest', [2, 8], { use: 'terrace' })))).toEqual({ Est: 24, Ouest: 12 })
    const project = gallery(limit('line', [3, 0], [3, 6]), set('line', ['storey'], 'et'), room('void', 'Vide', [5, 3], { storey: 'et', use: 'void' }))
    expect(rounded(area(projectRooms(project).get('void')!.boundary!))).toBe(24)
  })
})

describe('stairs in an area', () => {
  const choice = (value: boolean) => choose('stairsInRooms', value)
  /** Steps of 1 m over 4 m, and above them a hole of 4,00 × 1,20 m. */
  const storeys = (...more: Command[]) => house(
    ...shell('wall'), whole, room('hall', 'Hall', [9, 3]), stair('stair', path([1, 1.5], [5, 1.5])),
    ...shell('upper', [0, 12], { storey: 'et', base: at('high'), top: at('high', 3) }),
    slab('deck', box(-0.34, -0.34, 12.34, 6.34), at('high'), { storey: 'et', holes: [box(1, 0.9, 5, 2.1)] }), room('palier', 'Palier', [9, 3], { storey: 'et' }), ...more)

  test('are counted until the architect chooses, and the choice is asked', () => {
    expect(areas(storeys())).toEqual({ Hall: 72, Palier: 72 })
    expect(undecided(storeys())).toEqual(['stairsInRooms'])
    expect(areas(storeys(choice(true)))).toEqual({ Hall: 72, Palier: 72 })
    expect(undecided(storeys(choice(true)))).toEqual([])
  })

  test('are left out with the hole where they arrive', () => {
    // 72 − 4 × 1 = 68, and 72 − 4 × 1,20 = 67,20.
    expect(areas(storeys(choice(false)))).toEqual({ Hall: 68, Palier: 67.2 })
  })

  test('a stair over the hole of another one counts once', () => {
    const project = storeys(choice(false), stair('next', path([1, 1.5], [5, 1.5]), { storey: 'et', from: at('high'), to: at('high', 3) }))
    expect(areas(project)).toEqual({ Hall: 68, Palier: 67.2 })
  })

  test('the part of a stair that is too low under a roof is not taken away twice', () => {
    // Along both long walls the ceiling is at 1,00 m and rises at 45°: it is at 1,80 m after 0,80 m. 12 × (6 − 1,60) = 52,80.
    const under = (...more: Command[]) => house(...shell('wall'), whole, room('combles', 'Combles', [9, 3]), stair('stair', path([1, 1], [5, 1])),
      add('elements', { id: 'roof', type: 'roof', storey: 'rdc', outline: box(0, 0, 12, 6), holes: [], assembly: 'floor', top: at('zero', 1 + 0.3 * Math.SQRT2), slopes: { 0: given(45), 2: given(45) } }),
      choose('headroom', given(1.8)), ...more)
    expect(areas(under(choice(true)))).toEqual({ Combles: 52.8 })
    // The stair is between 0,50 and 1,50 m from the wall, and counts from 0,80: 52,80 − 4 × 0,70 = 50.
    expect(areas(under(choice(false)))).toEqual({ Combles: 50 })
  })

  test('the area waits for the width of the stair, only when it is left out', () => {
    const wide = set('stair', ['width'], unknown)
    expect(areas(storeys(wide))).toEqual({ Hall: 72, Palier: 72 })
    const project = storeys(choice(false), wide)
    expect(areas(project)).toEqual({ Hall: null, Palier: 67.2 })
    expect(projectRooms(project).get('hall')!.missing).toEqual([{ in: 'elements', id: 'stair', field: ['width'] }])
  })
})

describe('a terrace', () => {
  /** Its slab goes 3 m out from the house: 12 × 3 = 36. */
  const terrace = (...more: Command[]) => house(...shell('wall'), whole, slab('deck', box(0, 6.34, 12, 9.34), at('zero', -0.02)), room('t', 'Terrasse', [6, 8], { use: 'terrace' }), ...more)

  test('goes to the edge of its slab', () => expect(areas(terrace())).toEqual({ Terrasse: 36 }))

  test('goes to the edge of its slab behind a railing that stands on that edge, and not behind one that stands further in', () => {
    // A rail is 5 cm wide: placed along the edge, its middle is 2,5 cm inside.
    const around = (by: number) => railing('rail', path([by, 6.34], [by, 9.34 - by], [12 - by, 9.34 - by], [12 - by, 6.34]))
    expect(areas(terrace(around(0.025)))).toEqual({ Terrasse: 36 })
    // (12 − 2 × 0,50) × (3 − 0,50) = 27,50.
    expect(areas(terrace(around(0.5)))).toEqual({ Terrasse: 27.5 })
  })

  test('is not cut by a slab under it, nor by one overhead', () => {
    expect(areas(terrace(slab('tank', box(3, 7.34, 9, 12), at('zero', -0.6))))).toEqual({ Terrasse: 36 })
    expect(areas(terrace(slab('canopy', box(0, 6.34, 4, 9.34), at('zero', 2.6))))).toEqual({ Terrasse: 36 })
    expect(areas(terrace(slab('cellar', box(3, 7.34, 9, 12), at('zero', -2.7))))).toEqual({ Terrasse: 36 })
  })

  test('goes over a wall that ends under its floor, and up to a parapet', () => {
    const edge = (own: Record<string, unknown>) => wall('edge', [12, 9.34], [0, 9.34], { line: 'right', base: at('zero', -1), ...own })
    expect(areas(terrace(edge({ top: at('zero', -0.02) })))).toEqual({ Terrasse: 36 })
    // 12 × (3 − 0,34) = 31,92.
    expect(areas(terrace(edge({ top: at('zero', 1) })))).toEqual({ Terrasse: 31.92 })
    // The parapet is only 0,10 m thick above the floor: 12 × (3 − 0,10) = 34,80.
    expect(areas(terrace(edge({ top: at('zero', 1), upper: { assembly: 'thin', from: at('zero', -0.02), flush: 'right' } })))).toEqual({ Terrasse: 34.8 })
  })

  test('on the roof, says which walls of the storey below stand up in it without ending it', () => {
    // The walls of the ground floor go 0,90 m over the roof, and its slab goes under them to their outer faces: 12,68 × 6,68 = 84,7024.
    const roof = (top: number, ...more: Command[]) => house(...shell('wall', [0, 12], { top: at('high', top) }),
      slab('deck', box(-0.34, -0.34, 12.34, 6.34), at('high'), { storey: 'et' }), room('t', 'Toit-terrasse', [6, 3], { storey: 'et', use: 'terrace' }), ...more)
    const told = (project: Project) => analyse(project).warnings.filter(({ id }) => id.startsWith('low-walls:'))
    expect(areas(roof(0.9))).toEqual({ 'Toit-terrasse': 84.7024 })
    // 84,7024 − 12 × 6 = 12,70 m² of walls.
    expect(told(roof(0.9))).toEqual([{
      id: 'low-walls:t', concerns: ['t', 'wall-east', 'wall-north', 'wall-south', 'wall-west'],
      text: "4 murs de l'étage « RDC » dépassent de 0,90 m le sol de la pièce « Toit-terrasse » sans la limiter : 12,70 m² sous ces murs sont comptés dans sa surface. "
        + "Pour qu'elle s'arrête là, tracez une limite de pièce le long de ces murs, ou arrêtez sa dalle contre eux.",
    }])
    // Walls that end under the roof, or that the plan of the storey cuts, are not told: the first do not stand up, the others end the terrace.
    expect(told(roof(-0.3))).toEqual([])
    expect(told(roof(1.5))).toEqual([])
    expect(areas(roof(1.5))).toEqual({ 'Toit-terrasse': 72 })
    // With a limit along their inner faces, or a slab that stops against them, the terrace ends there and nothing is left to say.
    const along = add('elements', { id: 'along', type: 'limit', storey: 'et', path: path([0, 0], [12, 0], [12, 6], [0, 6], [0, 0]) })
    expect(areas(roof(0.9, along))).toEqual({ 'Toit-terrasse': 72 })
    expect(told(roof(0.9, along))).toEqual([])
    const inside = house(...shell('wall', [0, 12], { top: at('high', 0.9) }), slab('deck', box(0, 0, 12, 6), at('high'), { storey: 'et' }), room('t', 'Toit-terrasse', [6, 3], { storey: 'et', use: 'terrace' }))
    expect(areas(inside)).toEqual({ 'Toit-terrasse': 72 })
    expect(told(inside)).toEqual([])
  })

  test('on the earth, it ends where it was drawn and not at a slab under the ground', () => {
    const garden = (...more: Command[]) => house(...shell('wall'), railing('rail', path([0, 6.34], [0, 9.34], [12, 9.34], [12, 6.34])), room('t', 'Terrasse', [6, 7], { use: 'terrace' }), ...more)
    expect(areas(garden())).toEqual({ Terrasse: 36 })
    expect(areas(garden(slab('tank', box(3, 7.34, 9, 12), at('zero', -0.6))))).toEqual({ Terrasse: 36 })
    // A raised part is another floor: 36 − 6 × 2 = 24.
    expect(areas(garden(slab('step', box(3, 7.34, 9, 9.34), at('zero', 0.3))))).toEqual({ Terrasse: 24 })
  })
})
