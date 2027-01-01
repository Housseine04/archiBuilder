import { describe, expect, test } from 'vitest'
import { outputs, type Command, type Project } from '../src/core'
import { analyse } from '../src/project'
import { tables } from '../src/tables'
import { add, after, given, set, unknown } from './core-sample'
import { at, box, house, path, room, shell, slab } from './levels-house'
import { pitched, roofed } from './roofed-house'

const window = (id: string, sill: unknown, own: Record<string, unknown> = {}): Command => add('elements', {
  id, type: 'opening', storey: 'rdc', name: id, wall: 'wall-south', kind: 'window', position: given(8), width: given(1), sill, height: given(1.2), ...own,
})
const rowsOf = (project: Project) => tables(project).openings.rows
const sillOf = (project: Project, id: string) => rowsOf(project).find((row) => row.id === id)!.cells[5]

describe('the height of a sill, in the table of openings', () => {
  /** The walls start 0.60 m under the floor of the storey, and go up past the floor at 2.90. */
  const deep = (...more: Command[]) => house(
    ...shell('wall', [0, 12], { base: at('zero', -0.6), top: at('high', 3) }), slab('ground', box(-0.34, -0.34, 12.34, 6.34), at('zero')),
    slab('deck', box(7, 0, 12, 6), at('high'), { storey: 'et' }), room('sejour', 'Séjour', [3, 3]), ...more,
  )

  test('is told from the floor, wherever the wall starts', () => {
    // 1.50 − 0.60 = 0.90. At the foot of the door, 0.60 − 0.60 = 0.
    expect(sillOf(deep(window('F1', given(1.5))), 'F1')).toBe(0.9)
    expect(sillOf(deep(window('P1', given(0.6), { kind: 'door' })), 'P1')).toBe(0)
  })

  test('is told from the floor that is inside behind it', () => {
    // 4.50 − 0.60 = 3.90 over level 0,00. At x = 8.50 the floor is at 2.90, and at x = 2.50 there is none upstairs.
    expect(sillOf(deep(window('F1', given(4.5))), 'F1')).toBe(1)
    expect(sillOf(deep(window('F1', given(4.5), { position: given(2) })), 'F1')).toBe(3.9)
    // A terrace outside, 0.40 m over the floor, is not the floor of the room.
    expect(sillOf(deep(window('F1', given(1.5)), slab('terrace', box(6, -4, 12, -0.34), at('zero', 0.4))), 'F1')).toBe(0.9)
  })

  test('is not known while the foot of the wall or the sill is not', () => {
    expect(sillOf(deep(window('F1', unknown)), 'F1')).toBeNull()
    expect(sillOf(after(deep(window('F1', given(1.5))), [set('zero', ['elevation'], unknown, 'levels')]), 'F1')).toBeNull()
  })

  test('is asked for as what the model keeps, and not as what a sheet says', () => {
    const asked = (project: Project) => analyse(project).questions.map(({ text }) => text).filter((text) => text.includes('allège'))
    expect(asked(deep(window('F1', unknown)))).toEqual(["Quelle est la hauteur d'allège au-dessus du pied du mur de la fenêtre « F1 », en mètres ?"])
  })

  test('is counted again when a floor changes', () => {
    const before = deep(window('F1', given(1.5)))
    const now = after(before, [set('ground', ['top'], at('zero', -0.1))])
    expect(sillOf(now, 'F1')).toBe(1)
    expect(outputs(now).get('tables')).not.toBe(outputs(before).get('tables'))
  })
})

test('the windows of a roof and of its dormers are in the table', () => {
  const openings = [
    { id: 'front', kind: 'dormer', name: 'L1', side: 0, position: given(4), up: given(1), width: given(2), height: given(1.5), walls: given(0.2), slopes: {}, window: { position: given(0.5), sill: given(0.2), width: given(1), height: given(0.9) } },
    { id: 'light', kind: 'window', name: 'V1', side: 2, position: given(4), up: given(2), width: given(0.8), length: given(1.2) },
    { id: 'blind', kind: 'dormer', name: 'L2', side: 0, position: given(1), up: given(1), width: given(2), height: given(1.5), walls: given(0.2), slopes: {} },
  ]
  const project = roofed([pitched({ openings })])
  const rows = rowsOf(project)
  expect(rows.map(({ of, cells }) => [of, ...cells])).toEqual([
    // The attic floor is at 3.00 and the eaves at 4.00. 1.00 m up a slope of 45° is 0.707 m up: 4.707 + 0.20 − 3.00 = 1.91.
    ['roof', 'Combles', 'L1', 'Fenêtre de lucarne', 1, 0.9, 1.91],
    // 2.00 m up the slope: 4.00 + 1.414 on top. Square to the slope, the 0.20 m of the roof go 0.141 m down: 5.414 − 0.141 − 3.00 = 2.27.
    ['roof', 'Combles', 'V1', 'Fenêtre de toit', 0.8, 1.2, 2.27],
  ])
})
