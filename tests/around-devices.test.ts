import { describe, expect, test } from 'vitest'
import { carriedNote, carriedTo, correct, hide, leftNote, remove, shift } from '../src/around/commands'
import { toGlobe } from '../src/around/frame'
import { dragCorner, drawBuilding, moveNeighbour, moveTree, plantTree, type Done, type Site } from '../src/around/gestures'
import { isOnBuilding } from '../src/around/building'
import { makeModel } from '../src/around/model'
import { apply } from '../src/core'
import type { Command, Project, Surroundings } from '../src/core'
import { sampleVilla } from '../src/samples/villa'
import { isProject } from '../server/project/whole'
import { around, box, heightAt, neighbour, town } from './around-town'

const ROOF = { points: new Float64Array([40, -4, 30, 50, -4, 30, 50, 4, 30, 40, 4, 30, 40, 0, 39, 50, 0, 39]), faces: [[0, 1, 5, 4], [1, 2, 5], [2, 3, 4, 5], [3, 0, 4]] }
const extract = town({
  neighbours: [neighbour('o-shop', box(20, -4, 10, 8), { height: 9 }), neighbour('u-hall', box(40, -4, 10, 8), { height: 9, volume: ROOF })],
  trees: [{ id: 't-oak', at: [0, 30], height: 9 }],
})

const placed = (own: Partial<Surroundings> = {}): Project => {
  const villa = sampleVilla()
  return { ...villa, settings: { ...villa.settings, around: around(own) } }
}
const commandsOf = (gesture: Done<unknown>): Command[] => {
  if ('refused' in gesture) throw new Error(gesture.refused)
  return gesture.commands
}

const BOTH = 'Ce voisin est à la fois redessiné et déplacé, ce que deux appareils font en le changeant au même moment : refaites votre geste.'

describe('two devices that change the surroundings at the same moment', () => {
  /** Both make their commands from the same project. The server applies those of the second one, unchanged, after those of the first. */
  function both(start: Project, first: (site: Site) => Command[], second: (site: Site) => Command[]): Surroundings {
    const site: Site = { extract, around: start.settings.around! }
    const after = [first(site), second(site)].reduce((project, commands) => {
      const result = apply(project, commands, 'architect')
      if (!result.ok) throw new Error(result.reason)
      expect(isProject(result.project)).toBe(true)
      return result.project
    }, start)
    return after.settings.around!
  }
  const height = ({ around: now }: Site) => correct(now, 'o-shop', 12)
  const corner = (site: Site) => commandsOf(dragCorner(site, 'o-shop', { part: 0, ring: 0, corner: 2 }, [32, 6]))
  const redrawn = [{ outer: [[20, -4], [30, -4], [32, 6], [20, 4]], holes: [] }]

  test('a height given on one and a corner pulled on the other, of the same neighbour: both stay, in either order', () => {
    expect(both(placed(), height, corner).corrections).toEqual({ 'o-shop': { height: 12, outline: redrawn } })
    expect(both(placed(), corner, height).corrections).toEqual({ 'o-shop': { outline: redrawn, height: 12 } })
  })

  test('hidden on one and moved on the other: it stays hidden, at its new place', () => {
    const moved = (site: Site) => commandsOf(moveNeighbour(site, 'o-shop', [3, 0]))
    expect(both(placed(), ({ around: now }) => hide(now, ['o-shop']), moved).corrections).toEqual({ 'o-shop': { hidden: true, moved: [3, 0] } })
  })

  test('the first building added on one and the first tree on the other: both are there', () => {
    const building = (site: Site) => commandsOf(drawBuilding(site, 'a-house', box(60, -4, 10, 8), 6))
    const tree = (site: Site) => commandsOf(plantTree(site, 'a-elm', [10, 20], null))
    expect(Object.keys(both(placed(), building, tree).own!)).toEqual(['a-house', 'a-elm'])
  })

  test('the only added tree removed on one while the other adds a building: the building stays', () => {
    const start = placed({ own: { 'a-elm': { at: [10, 20] } } })
    const building = (site: Site) => commandsOf(drawBuilding(site, 'a-house', box(60, -4, 10, 8), 6))
    expect(Object.keys(both(start, building, ({ around: now }) => remove(now, 'a-elm')).own!)).toEqual(['a-house'])
    expect(both(start, ({ around: now }) => remove(now, 'a-elm'), building).own).toEqual({ 'a-house': { outline: [{ outer: box(60, -4, 10, 8), holes: [] }], height: 6 } })
  })

  test('the last part of a correction taken away leaves no correction, and the last added thing no list', () => {
    const start = placed({ corrections: { 'o-shop': { moved: [3, 0] } }, own: { 'a-elm': { at: [10, 20] } } })
    const now = both(start, ({ around: here }) => shift(here, 'o-shop', [-3, 0]), ({ around: here }) => remove(here, 'a-elm'))
    expect(now.corrections).toEqual({})
    expect(now).not.toHaveProperty('own')
  })

  test('redrawn on one and moved on the other: the second one is refused in words, nothing is lost without a word', () => {
    const start = placed()
    const site: Site = { extract, around: start.settings.around! }
    const first = apply(start, corner(site), 'architect')
    const second = first.ok ? apply(first.project, commandsOf(moveNeighbour(site, 'o-shop', [3, 0])), 'architect') : first
    expect(second).toMatchObject({ ok: false, reason: BOTH })
  })

  test('moved on one and redrawn on the other, which had not seen the move: the second one is refused in the same words, and the move stays', () => {
    const start = placed()
    const site: Site = { extract, around: start.settings.around! }
    const first = apply(start, commandsOf(moveNeighbour(site, 'o-shop', [3, 0])), 'architect')
    if (!first.ok) throw new Error(first.reason)
    expect(apply(first.project, corner(site), 'architect')).toMatchObject({ ok: false, reason: BOTH })
    // Redrawn by who sees the move, the outline says where it stands and the move goes.
    const seen = apply(first.project, commandsOf(dragCorner({ extract, around: first.project.settings.around! }, 'o-shop', { part: 0, ring: 0, corner: 2 }, [35, 6])), 'architect')
    expect(seen.ok && seen.project.settings.around!.corrections).toEqual({ 'o-shop': { outline: [{ outer: [[23, -4], [33, -4], [35, 6], [23, 4]], holes: [] }] } })
  })

  test('an added tree removed on one and dragged on the other: the second one reads that it is gone', () => {
    const start = placed({ own: { 'a-elm': { at: [10, 20] } } })
    const site: Site = { extract, around: start.settings.around! }
    const first = apply(start, remove(site.around, 'a-elm'), 'architect')
    const second = first.ok ? apply(first.project, commandsOf(moveTree(site, 'a-elm', [2, 0])), 'architect') : first
    expect(second).toMatchObject({ ok: false, reason: "Ce bâtiment ou cet arbre ajouté n'existe plus : il a été supprimé entre-temps." })
  })
})

describe('the same place collected again, where the maps name things differently', () => {
  // The same buildings, as the real volumes of a town name them, and the same tree under another number.
  const real = town({
    id: 'real',
    neighbours: [neighbour('u-1', box(20.2, -4, 10, 8), { height: 9 }), neighbour('u-2', box(40, -4, 10, 8), { height: 9, volume: ROOF }), neighbour('u-3', box(70, 0, 10, 8))],
    trees: [{ id: 't-7', at: [0.3, 30], height: 9 }],
  })
  const before = around({
    corrections: { 'o-shop': { height: 12, outline: [{ outer: box(20, -4, 14, 8), holes: [] }] }, 'u-hall': { hidden: true }, 't-oak': { moved: [2, 0] } },
  })

  test('every change goes to what stands at the same place, and nothing is added on top of it', () => {
    const kept = carriedTo(real, { around: before, centre: extract.centre, maps: extract })!
    expect(kept.corrections).toEqual({ 'u-1': { height: 12, outline: [{ outer: box(20, -4, 14, 8), holes: [] }] }, 'u-2': { hidden: true }, 't-7': { moved: [2, 0] } })
    expect(kept).toMatchObject({ own: {}, adopted: [], lost: [] })
    expect(carriedNote(kept)).toBeNull()
    // And back, when the first maps are collected again.
    const back = carriedTo(extract, { around: { ...before, corrections: kept.corrections }, centre: real.centre, maps: real })!
    expect(back.corrections).toEqual(before.corrections)
  })

  test('without the maps of before, or when nothing stands there any more, the architect is told what goes and what stays', () => {
    const blind = carriedTo(real, { around: before, centre: extract.centre })!
    expect(blind).toMatchObject({ corrections: {}, adopted: ['a-o-shop'], lost: ['u-hall', 't-oak'] })
    const empty = carriedTo({ ...real, neighbours: [], trees: [] }, { around: { ...before, corrections: { 'o-shop': { outline: [{ outer: box(20, -4, 14, 8), holes: [] }] } } }, centre: extract.centre, maps: extract })!
    expect(empty.own).toEqual({ 'a-o-shop': { outline: [{ outer: box(20, -4, 14, 8), holes: [] }] } })
    expect(carriedNote(empty)).toBe("Un voisin que vous aviez redessiné n'est plus sur les cartes : son contour reste, comme un bâtiment ajouté par vous. La hauteur que la carte donnait n'est pas reprise : elle est à donner.")
  })

  test('what kept its name is the same as before, and never takes the change of another one that is gone', () => {
    const was = town({ neighbours: [neighbour('o-a', box(0, 0, 10, 10)), neighbour('o-b', box(4, 0, 10, 10))], trees: [{ id: 't-1', at: [0, 30], height: null }, { id: 't-2', at: [0.8, 30], height: null }] })
    const now = town({ id: 'now', neighbours: [neighbour('o-b', box(4, 0, 10, 10))], trees: [{ id: 't-2', at: [0.8, 30], height: null }] })
    const kept = carriedTo(now, { around: around({ corrections: { 'o-a': { hidden: true }, 't-1': { moved: [5, 0] } } }), centre: was.centre, maps: was })!
    expect(kept).toMatchObject({ corrections: {}, lost: ['o-a', 't-1'] })
    expect(carriedNote(kept)).toBe('2 de vos changements ne retrouvent pas leur voisin ou leur arbre sur les nouvelles cartes : ils sont retirés.')
  })

  test('a neighbour that the new maps cut in two keeps its change on the larger part, and the architect is told', () => {
    const was = town({ neighbours: [neighbour('o-a', box(0, 0, 20, 10)), neighbour('o-next', box(20, 0, 10, 10))] })
    const now = town({ id: 'now', neighbours: [neighbour('u-1', box(0, 0, 12, 10)), neighbour('u-2', box(12, 0, 8, 10)), neighbour('u-next', box(19.8, 0, 10, 10))] })
    const kept = carriedTo(now, { around: around({ corrections: { 'o-a': { hidden: true }, 'o-next': { height: 7 } } }), centre: was.centre, maps: was })!
    // The house next door, drawn 20 cm over the wall by the new maps, is no part of it.
    expect(kept).toMatchObject({ corrections: { 'u-1': { hidden: true }, 'u-next': { height: 7 } }, split: ['u-1'], lost: [] })
    expect(carriedNote(kept)).toBe("Un voisin que vous aviez changé est en plusieurs bâtiments sur les nouvelles cartes : votre changement n'en suit qu'un. Vérifiez-le sur le plan du site.")
  })

  test('what the architect added and that lies outside the circle of the new maps goes, and the architect is told', () => {
    const west = { ...extract, id: 'west', centre: toGlobe(extract.centre)([-240, 0]) }
    const added = around({ own: { 'a-far': { outline: [{ outer: box(280, 0, 10, 8), holes: [] }] }, 'a-elm': { at: [290, 0] }, 'a-near': { at: [-200, 0] } } })
    const kept = carriedTo(west, { around: added, centre: extract.centre, maps: extract })!
    expect(kept).toMatchObject({ own: { 'a-near': { at: [40, 0] } }, outside: ['a-far', 'a-elm'], lost: [] })
    expect(Object.keys(kept.own)).toEqual(['a-near'])
    expect(carriedNote(kept)).toBe('2 bâtiments ou arbres que vous aviez ajoutés sont hors de la zone des nouvelles cartes : ils sont retirés.')
  })

  test('250 m away or more, nothing is taken along and the architect is told', () => {
    const far = { ...extract, id: 'far', centre: toGlobe(extract.centre)([250.5, 0]) }
    expect(carriedTo(far, { around: before, centre: extract.centre, maps: extract })).toBeNull()
    expect(leftNote(before)).toBe("Ce lieu est à 250 m ou plus du précédent : ce que vous aviez changé aux alentours n'y est pas repris. « Annuler » ramène le lieu précédent, avec vos changements.")
    expect(leftNote(around())).toBeNull()
  })
})

test('a neighbour with real faces moved up or down a slope keeps its height above its ground', () => {
  // The ground rises by 1 m every 20 m to the north: the ridge stays 9 m above it.
  for (const north of [20, 60, -60]) {
    const moved = around({ corrections: { 'u-hall': { moved: [0, north] } } })
    const model = makeModel(extract, { around: moved, north: 90, footprint: [], hasBasement: false })!
    expect(heightAt(model.volumes, 45, north)).toBeCloseTo(9 + north / 20, 2)
    expect(model.beside.find(({ footprint }) => footprint[0]!.outer[0]![1] === north - 4)?.height).toBeCloseTo(9 + north / 20, 2)
  }
})

describe('what comes from outside and is no building', () => {
  const judged = (part: object): string => {
    const villa = sampleVilla()
    const to = { ...around(), ...part }
    const result = apply(villa, [{ do: 'settings', field: ['around'], to }], 'architect')
    expect(isProject({ ...villa, settings: { ...villa.settings, around: to } })).toBe(result.ok)
    return result.ok ? 'accepted' : result.reason
  }
  const yard = box(5, 5, 4, 4).reverse()

  test.each([
    ['an added building of 99 999 m', { own: { 'a-1': { outline: [{ outer: box(0, 0, 4, 4), holes: [] }], height: 99999 } } }, 'Hauteur : il faut 1\u202f000 au plus.'],
    ['an added tree of 99 999 m', { own: { 'a-1': { at: [0, 0], height: 99999 } } }, 'Hauteur : il faut 1\u202f000 au plus.'],
    ['a correction of what the architect added', { own: { 'a-1': { at: [0, 0] } }, corrections: { 'a-1': { height: 9 } } }, '« around.corrections.a-1 » : une correction est pour un voisin ou un arbre de la carte.'],
    ['a neighbour moved by nothing', { corrections: { 'o-shop': { moved: [0, 0] } } }, '« around.corrections.o-shop.moved » : il faut un déplacement.'],
    ['the same part twice', { own: { 'a-1': { outline: [{ outer: box(0, 0, 4, 4), holes: [] }, { outer: box(0, 0, 4, 4), holes: [] }] } } }, 'Contour : une partie ou une cour y est deux fois.'],
    ['a part in another', { own: { 'a-1': { outline: [{ outer: box(0, 0, 20, 20), holes: [] }, { outer: box(5, 5, 4, 4), holes: [] }] } } }, 'Contour : une partie est dans une autre.'],
    ['two parts over each other, whose corners lie on the sides of the other', { own: { 'a-1': { outline: [{ outer: box(0, 0, 4, 4), holes: [] }, { outer: box(2, 0, 4, 4), holes: [] }] } } }, 'Contour : une partie est dans une autre.'],
    ['the same part twice, with a corner more', { own: { 'a-1': { outline: [{ outer: box(0, 0, 4, 4), holes: [] }, { outer: [[0, 0], [2, 0], [4, 0], [4, 4], [0, 4]], holes: [] }] } } }, 'Contour : une partie est dans une autre.'],
    ['a part in another, along its walls', { own: { 'a-1': { outline: [{ outer: box(0, 0, 4, 4), holes: [] }, { outer: box(0, 0, 4, 2), holes: [] }] } } }, 'Contour : une partie est dans une autre.'],
    ['a courtyard that leaves through two corners', { own: { 'a-1': { outline: [{ outer: box(0, 0, 10, 10), holes: [[[5, 5], [10, 10], [20, 5], [10, 0]]] }] } } }, 'Contour : une cour sort du bâtiment.'],
    ['a courtyard that takes the whole building', { own: { 'a-1': { outline: [{ outer: box(0, 0, 4, 4), holes: [[[0, 4], [4, 4], [4, 0], [2, 0], [0, 0]]] }] } } }, "Contour : il n'entoure aucune surface."],
    ['a courtyard in another', { own: { 'a-1': { outline: [{ outer: box(0, 0, 20, 20), holes: [box(2, 2, 12, 12).reverse(), yard] }] } } }, 'Contour : une cour est dans une autre.'],
    ['the same courtyard twice', { own: { 'a-1': { outline: [{ outer: box(0, 0, 20, 20), holes: [yard, yard] }] } } }, 'Contour : une partie ou une cour y est deux fois.'],
  ])('%s: refused in words, on the device and on the server', (_name, part, reason) => {
    expect(judged(part)).toBe(reason)
  })

  test('more settings changed at once than any gesture asks are refused before anything is checked', () => {
    const hides = (count: number): Command[] => Array.from({ length: count }, (_, i) => ({ do: 'settings', field: ['around', 'corrections', `o-${i}`, 'hidden'], to: true }))
    expect(apply(placed(), hides(500), 'architect').ok).toBe(true)
    expect(apply(placed(), hides(501), 'architect')).toEqual({ ok: false, index: 0, reason: 'Trop de réglages sont changés à la fois : il en faut 500 au plus.' })
  })

  test('two parts that share a wall, and a part that stands in the courtyard of another, are buildings', () => {
    expect(judged({ own: { 'a-1': { outline: [{ outer: box(0, 0, 4, 4), holes: [] }, { outer: box(4, 0, 4, 4), holes: [] }] } } })).toBe('accepted')
    expect(judged({ own: { 'a-1': { outline: [{ outer: box(0, 0, 20, 20), holes: [box(4, 4, 12, 12).reverse()] }, { outer: box(8, 8, 4, 4), holes: [] }] } } })).toBe('accepted')
    // Against the wall of the courtyard, and a courtyard against the wall of the building.
    expect(judged({ own: { 'a-1': { outline: [{ outer: box(0, 0, 20, 20), holes: [box(4, 4, 12, 12).reverse()] }, { outer: box(4, 8, 4, 4), holes: [] }] } } })).toBe('accepted')
    expect(judged({ own: { 'a-1': { outline: [{ outer: box(0, 0, 20, 20), holes: [box(0, 4, 12, 12).reverse()] }] } } })).toBe('accepted')
  })
})

test('a building that the architect added where the building of the project goes is known, so that the screen can say it', () => {
  const footprint = [{ outer: box(18, -6, 14, 12), holes: [] }]
  const added = around({ own: { 'a-in': { outline: [{ outer: box(20, -4, 8, 6), holes: [] }] }, 'a-far': { outline: [{ outer: box(80, 0, 8, 6), holes: [] }] }, 'a-elm': { at: [22, 0] } } })
  expect(['a-in', 'a-far', 'a-elm', 'o-shop'].map((id) => isOnBuilding(extract, added, 90, footprint, id))).toEqual([true, false, false, false])
})
