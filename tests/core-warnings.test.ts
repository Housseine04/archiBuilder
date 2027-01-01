import { describe, expect, test } from 'vitest'
import { warnings } from '../src/core'
import type { Command } from '../src/core'
import { decimal } from '../src/core/french'
import { add, after, building, given, measured, set, unknown } from './core-sample'

const texts = (...commands: Command[]) => warnings(after(building(), commands)).map((warning) => warning.text)

test('a sound building has no warning', () => {
  expect(texts()).toEqual([])
})

describe('openings and their wall (10 m long, 2,85 m high)', () => {
  test('wider than the wall', () => {
    expect(texts(set('window0', ['width'], given(10.5)))).toEqual(['La fenêtre « F0 » (10,50 m) est plus large que le mur « south 0 » (10,00 m).'])
  })

  test('beyond the end: 9 + 1,5 - 10 = 0,50 m', () => {
    expect(texts(set('window0', ['position'], given(9)))).toEqual(['La fenêtre « F0 » dépasse la fin du mur « south 0 » de 0,50 m.'])
    expect(texts(set('window0', ['position'], given(8.5)))).toEqual([])
  })

  test('before the start', () => {
    expect(texts(set('window0', ['position'], given(-0.3)))).toEqual(['La fenêtre « F0 » commence 0,30 m avant le début du mur « south 0 ».'])
  })

  test('above the top: 0,90 + 2,00 - 2,85 = 0,05 m', () => {
    expect(texts(set('window0', ['height'], given(2)))).toEqual(['La fenêtre « F0 » dépasse le haut du mur « south 0 » de 0,05 m.'])
    expect(texts(set('window0', ['height'], given(1.95)))).toEqual([])
  })

  test('below the bottom', () => {
    expect(texts(set('window0', ['sill'], given(-0.1)))).toEqual(['La fenêtre « F0 » descend 0,10 m sous le bas du mur « south 0 ».'])
  })

  test('on a half circle of 4 m across, the wall is 2 x 3,1416 = 6,28 m long', () => {
    const curve = set('south0', ['path'], { points: [[0, 0], [4, 0]], bulges: { 0: 1 } })
    expect(texts(curve, set('window0', ['position'], given(4.78)))).toEqual([])
    expect(texts(curve, set('window0', ['position'], given(4.8)))).toHaveLength(1)
  })

  test('nothing is said about what is unknown', () => {
    expect(texts(set('window0', ['width'], unknown))).toEqual([])
    expect(texts(set('window0', ['height'], given(2)), set('under-slab', ['value'], unknown, 'globals'))).toEqual([])
    // 2.90 m is more than the 2.85 m of the wall, but nothing is drawn from a sill that is not known.
    expect(texts(set('window0', ['sill'], unknown), set('window0', ['height'], given(2.9)))).toEqual([])
  })

  test('starting after the end, whatever its width: 10,40 - 10,00 = 0,40 m', () => {
    expect(texts(set('window0', ['position'], given(10.4)), set('window0', ['width'], unknown)))
      .toEqual(['La fenêtre « F0 » commence 0,40 m après la fin du mur « south 0 ».'])
  })
})

describe('two openings on the same wall', () => {
  const second = (position: number, sill: number) => add('elements', {
    id: 'second', type: 'opening', storey: 'S0', name: 'F9', wall: 'south0', kind: 'window',
    position: given(position), width: given(1), sill: given(sill), height: given(0.5),
  })

  test('overlap when they share a part of the wall (the first goes from 1,00 to 2,50 m)', () => {
    expect(texts(second(2.4, 1))).toEqual(['La fenêtre « F9 » et la fenêtre « F0 » se chevauchent sur le mur « south 0 ».'])
  })

  test('do not overlap side by side, or one above the other (the first ends at 2,25 m)', () => {
    expect(texts(second(2.5, 1))).toEqual([])
    expect(texts(second(1, 2.25))).toEqual([])
  })
})

describe('levels', () => {
  test('a storey placed above another one but not higher', () => {
    expect(texts(set('S1', ['order'], 5, 'storeys'))).toEqual([
      "L'étage « R+1 » est placé au-dessus de « R+2 », mais son niveau (3,05 m) n'est pas plus haut (6,10 m).",
    ])
  })

  test('a height below zero is written with a true minus sign, not with a hyphen', () => {
    // R+2 goes down from 6,10 m to −1,25 m, below R+1 at 3,05 m.
    expect(texts(set('L2', ['elevation'], given(-1.25), 'levels')).find((text) => text.startsWith("L'étage"))).toBe(
      "L'étage « R+2 » est placé au-dessus de « R+1 », mais son niveau (−1,25 m) n'est pas plus haut (3,05 m).",
    )
    expect([-0.45, -0.145, -0.0001, 0.2].map(decimal)).toEqual(['−0,45', '−0,145', '0,00', '0,20'])
  })

  test('a wall and a stair that go down', () => {
    const stair = add('elements', {
      id: 'stair', type: 'stair', storey: 'S0', name: 'E1', path: { points: [[5, 1], [9, 1]] }, width: given(1), risers: given(3),
      from: { level: 'L1' }, to: { level: 'L0' }, thickness: given(0.15),
    })
    expect(texts(stair)).toEqual(["L'escalier « E1 » n'arrive pas plus haut que son départ (de 3,05 m à 0,00 m)."])
    expect(texts(set('partition0', ['top'], { level: 'L0' }), { do: 'remove', from: 'elements', id: 'door0' })).toEqual([
      "Le mur « partition 0 » n'a pas de hauteur : son haut n'est pas au-dessus de son bas (de 0,00 m à 0,00 m).",
    ])
  })

  test('a stair is never judged by a rule of thumb: 3 risers for 3,05 m is the choice of the architect', () => {
    expect(texts(add('elements', {
      id: 'stair', type: 'stair', storey: 'S0', path: { points: [[5, 1], [9, 1]] }, width: given(1), risers: given(3),
      from: { level: 'L0' }, to: { level: 'L1' }, thickness: given(0.15),
    }))).toEqual([])
  })

  test('a measured level that is 7 cm from the written height is marked to be checked', () => {
    const height = add('dimensions', { id: 'h', sheet: 'sheet', value: 3.05, measures: { kind: 'levels', from: 'L0', to: 'L1' } })
    expect(texts(height, set('L1', ['elevation'], measured(3.12), 'levels'))).toEqual([
      'La hauteur entre « RDC » et « R+1 » est écrite 3,05 m et mesurée 3,12 m : à vérifier.',
    ])
    expect(texts(height, set('L1', ['elevation'], measured(3.09), 'levels'))).toEqual([])
  })
})
