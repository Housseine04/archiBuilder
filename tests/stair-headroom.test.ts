import { describe, expect, test } from 'vitest'
import type { Command, Point } from '../src/core'
import { analyse } from '../src/project'
import { add, given, set, unknown } from './core-sample'
import { pitched, roofed } from './roofed-house'

/**
 * From the ground floor to the attic at 3.00, 15 risers of 0.20 m and steps of 0.20 m: 2.80 m long. The attic floor is 0.20 m thick, and the
 * underside of the roof is at 3.717 m over the eaves line, and goes up as much as one goes in.
 */
const climb = (from: Point, to: Point, hole: readonly [low: number, high: number], own: Record<string, unknown> = {}): Command[] => [
  add('elements', {
    id: 'stair', type: 'stair', storey: 'ground', name: 'E1', path: { points: [from, to] }, width: given(0.9), risers: given(15),
    from: { level: 'ground' }, to: { level: 'attic' }, thickness: given(0.15), ...own,
  }),
  set('attic-floor', ['holes'], [{ points: [[4.5, hole[0]], [5.5, hole[0]], [5.5, hole[1]], [4.5, hole[1]]] }]),
]
const said = (commands: Command[], roof = pitched()) => analyse(roofed([roof, ...commands])).warnings.filter(({ id }) => id.startsWith('low:')).map(({ text }) => text)

describe('the height that is free above a stair', () => {
  test('is told when one cannot stand under the roof', () => {
    // The 14th step is at 2.80 and ends 0.30 m from the eaves line: 3.717 + 0.30 − 2.80 = 1.22 m.
    expect(said(climb([5, 3.1], [5, 0.3], [0.3, 3.1]))).toEqual(["L'escalier « E1 » n'a que 1,22 m de hauteur libre au-dessus de sa marche 14, sous le toit « Toit » : on n'y passe pas debout."])
  })

  test('is told when the hole is too short', () => {
    // The hole begins at 2.10. The 8th step is at 1.60 and ends there, under a floor whose underside is at 2.80: 1.20 m.
    expect(said(climb([5, 0.5], [5, 3.3], [2.1, 3.3]))).toEqual(["L'escalier « E1 » n'a que 1,20 m de hauteur libre au-dessus de sa marche 8, sous la dalle « Plancher attic » : on n'y passe pas debout."])
  })

  test('is not mentioned when one passes, nor while it is not known', () => {
    // Towards the ridge, with a hole as long as the stair.
    expect(said(climb([5, 0.5], [5, 3.3], [0.5, 3.3]))).toEqual([])
    expect(said(climb([5, 3.1], [5, 0.3], [0.3, 3.1], { risers: unknown }))).toEqual([])
    expect(said(climb([5, 3.1], [5, 0.3], [0.3, 3.1]), pitched({ slopes: { 0: unknown, 2: unknown } }))).toEqual([])
  })
})
