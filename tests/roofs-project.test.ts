import { describe, expect, test } from 'vitest'
import { outputs, questions } from '../src/core'
import type { Project, Roof, Value } from '../src/core'
import { makeRoof, roofOf } from '../src/roofs'
import { add, after, given, refusal, set, unknown } from './core-sample'
import { at, box, element, extent, isClosed, path, pieces, project, volume } from './shapes-building'

/** 10 by 6 m, 0.20 m thick, its edge at 3.00 m. */
const gabled = { name: 'Maison', outline: box(0, 0, 10, 6), holes: [], assembly: 'deck', top: at('above'), slopes: { 0: given(45), 2: given(45) } }
const window = { id: 'w', kind: 'window', name: 'Bain', side: 0, position: given(1), up: given(1), width: given(0.8), length: given(1.2), finish: 'steel' }
const dormer = { id: 'd', kind: 'dormer', side: 2, position: given(1), up: given(0.5), width: given(2), height: given(1.5), walls: given(0.15), slopes: { sides: given(30) }, finish: 'brick' }

const withRoof = (own: Record<string, unknown> = {}) => project(element('roof', 'r', { ...gabled, ...own }))
const roofIn = (one: Project) => one.elements.r as Roof
const shapeOf = (own?: Record<string, unknown>) => {
  const one = withRoof(own)
  return makeRoof(one, roofIn(one))
}

describe('a roof of the project', () => {
  test('has one volume for each layer, with its finish', () => {
    const shape = shapeOf()
    expect(shape.pieces.map(({ role, layer, finish }) => [role, layer, finish])).toEqual([['layer', 'finish', 'oak'], ['layer', 'structure', null]])
    // 60 m² × 0.20 m × √2.
    expect(volume(...shape.pieces)).toBeCloseTo(16.971, 3)
    expect([shape.pieces.every(isClosed), shape.incomplete, extent(...shape.pieces).z]).toEqual([true, [], [2.7172, 6]])
  })

  test('is the same whichever way its outline was drawn', () => {
    // Sides 0 and 2 are the long ones in both. 1 m from the first point of side 0 is at the other end.
    const one = withRoof({ outline: path([10, 0], [0, 0], [0, 6], [10, 6]), openings: [window, dormer] })
    const answer = roofOf(one, roofIn(one))
    if (!answer.ok) throw new Error(answer.reason)
    const [xs, [front]] = [answer.made.windows[0]!.outside.map(([x]) => Math.round(x * 1e6) / 1e6), answer.made.dormers.map((made) => extent(made.front).x)]
    expect([Math.min(...xs), Math.max(...xs), front]).toEqual([8.2, 9, [1, 3]])
  })

  test('with a curved side rises from every part of it', () => {
    // A half circle with a radius of 3 m, bulging outwards.
    const shape = shapeOf({ outline: { points: [[0, 0], [10, 0], [10, 6], [0, 6]], bulges: { 1: -1 } }, slopes: { 0: given(45), 1: given(45), 2: given(45) } })
    expect([shape.incomplete, shape.pieces.every(isClosed)]).toEqual([[], true])
    // (60 + 9π ÷ 2) × 0.20 × √2, with arcs replaced by short lines.
    expect(volume(...shape.pieces)).toBeCloseTo((60 + 4.5 * Math.PI) * 0.2 * Math.SQRT2, 1)
    expect(extent(...shape.pieces).z[1]).toBe(6)
  })

  test('has the frame and the glass of its windows, and the walls of its dormers', () => {
    const shape = shapeOf({ openings: [window, dormer] })
    expect(shape.incomplete).toEqual([])
    expect(shape.pieces.every((piece) => isClosed(piece) && volume(piece) > 0)).toBe(true)
    expect([pieces(shape, 'frame'), pieces(shape, 'glass'), pieces(shape, 'body'), pieces(shape, 'layer')].map((list) => list.map(({ finish }) => finish)))
      .toEqual([['steel'], [null], ['brick', 'brick'], ['oak', null, 'oak', null]])
  })
})

describe('what is unknown stays unknown', () => {
  test('a side without an angle leaves the roof flat, and says which one', () => {
    const shape = shapeOf({ slopes: { 0: given(45), 2: unknown } })
    expect([shape.pieces.length, shape.outline?.z]).toEqual([0, 3])
    expect(shape.incomplete).toEqual(["Le toit « Maison » n'a pas encore de volume : il manque la pente du côté 3."])
  })

  test('so do an overhang, a gable, a second slope and a flat part', () => {
    const shape = shapeOf({ sides: { 0: { overhang: unknown, gable: unknown }, 2: { upper: { height: unknown, slope: unknown } } }, flatAbove: unknown })
    expect(shape.incomplete).toEqual(["Le toit « Maison » n'a pas encore de volume : il manque le débord du côté 1, la hauteur du pignon du côté 1, "
      + 'la hauteur du changement de pente du côté 3, la seconde pente du côté 3 et la hauteur de la partie plate.'])
  })

  test('so does the slope under a second one or over a gable, on a side that has none', () => {
    for (const own of [{ upper: { height: given(1), slope: given(30) } }, { gable: given(1) }]) {
      expect(shapeOf({ sides: { 1: own } }).incomplete).toEqual(["Le toit « Maison » n'a pas encore de volume : il manque la pente du côté 2."])
    }
  })

  test('an opening without a size is left out of a roof that is drawn', () => {
    const shape = shapeOf({ openings: [{ ...window, width: unknown }, { ...dormer, slopes: { front: unknown } }] })
    expect(shape.pieces.length).toBe(2)
    expect(shape.incomplete).toEqual([
      "Le toit « Maison » n'est pas encore percé partout : il manque la largeur de la fenêtre de toit « Bain » et la pente avant d'une lucarne.",
    ])
  })

  test('each value becomes a question', () => {
    const one = withRoof({ slopes: { 0: given(45), 2: unknown }, sides: { 0: { overhang: unknown } }, openings: [{ ...window, length: unknown }] })
    expect(questions(one).map(({ text }) => text)).toEqual(expect.arrayContaining([
      'Quelle est la pente du côté 3 du toit « Maison », en degrés ?',
      'Quel est le débord du côté 1 du toit « Maison », en mètres ?',
      'Quelle est la longueur de la fenêtre de toit « Bain » du toit « Maison », en mètres ?',
    ]))
  })

  test('the question about the slope says which sides wait for it, unless all of them do', () => {
    const asked = (slopes: Record<number, Value>) => questions(withRoof({ slopes })).map(({ text }) => text).filter((text) => text.includes('pente'))
    expect(asked({ 0: unknown, 2: unknown })).toEqual(['Quelle est la pente du toit « Maison », en degrés ?'])
    expect(asked({ 0: unknown, 1: given(60), 2: unknown })).toEqual(['Quelle est la pente des côtés 1 et 3 du toit « Maison », en degrés ?'])
  })
})

test('openings that have no place are named', () => {
  const shape = shapeOf({ openings: [{ ...window, length: given(6) }] })
  expect(shape.incomplete).toEqual(["Le toit « Maison » n'est pas percé partout : la fenêtre de toit « Bain » dépasse de son versant."])
})

test('holes that touch the edge, and a flat part under a gable, are refused', () => {
  expect(shapeOf({ holes: [box(4, 0, 6, 2)] }).incomplete).toEqual([
    "Le toit « Maison » n'a pas encore de volume : une de ses trémies sort de son contour, ou en touche une autre.",
  ])
  expect(shapeOf({ sides: { 2: { gable: given(1) } }, flatAbove: given(0.5) }).incomplete).toEqual([
    "Le toit « Maison » n'a pas encore de volume : sa partie plate n'est pas au-dessus du pignon du côté 3.",
  ])
})

describe('the project', () => {
  test('accepts what a roof can have, and refuses the rest', () => {
    const whole = {
      holes: [box(4, 2, 6, 4)], slopes: { 0: given(45), 2: given(45), 4: given(30) },
      sides: { 0: { overhang: given(0.5), upper: { height: given(1), slope: given(30) } } }, flatAbove: given(2), eaves: 'square', openings: [window, dormer],
    }
    const command = (own: Record<string, unknown>) => refusal(project(), [element('roof', 'r', { ...gabled, ...own })])
    expect(command(whole)).toBe('accepted')
    expect(command({ slopes: { 4: given(45) } })).not.toBe('accepted')
    expect(command({ sides: { 0: { overhang: given(-1) } } })).not.toBe('accepted')
    expect(command({ eaves: 'round' })).not.toBe('accepted')
    expect(command({ openings: [{ ...window, side: 4 }] })).not.toBe('accepted')
    expect(command({ openings: [{ ...window, kind: 'door' }] })).not.toBe('accepted')
  })

  test('draws again what shows the roof when one of these values changes', () => {
    const one = withRoof({ sides: { 0: { overhang: given(0.5) } }, openings: [window] })
    const changed = (next: Project) => [...outputs(next)].filter(([id, signature]) => outputs(one).get(id) !== signature).map(([id]) => id)
    expect(changed(after(one, [set('r', ['sides', 0, 'overhang'], given(0.6))]))).toContain('solid:r')
    expect(changed(after(one, [set('r', ['openings', 0, 'width'], given(0.9))]))).toContain('solid:r')
    expect(changed(after(one, [set('r', ['name'], 'Grange')]))).not.toContain('solid:r')
  })

  test('keeps the height from which an area under a slope counts', () => {
    const one = withRoof()
    expect(one.settings.headroom).toBe(undefined)
    expect(after(one, [{ do: 'settings', field: ['headroom'], to: given(1.7) }]).settings.headroom).toEqual(given(1.7))
  })
})

test('a built roof is kept as long as its values are the same', () => {
  const one = withRoof()
  const first = roofOf(one, roofIn(one))
  const beside = after(one, [add('finishes', { id: 'blue', name: 'Bleu', pattern: 'plain', colour: '#223355' })])
  expect(roofOf(beside, roofIn(beside))).toBe(first)
  const thicker = after(one, [set('deck', ['layers', 0, 'thickness'], given(0.1), 'assemblies')])
  expect(roofOf(thicker, roofIn(thicker))).not.toBe(first)
})
