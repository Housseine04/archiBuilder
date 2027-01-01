import { expect, test } from 'vitest'
import type { Element, Project, Wall } from '../src/core/types'
import { dress, reached, sideOf, type Look } from '../src/app/facade'
import { PATTERNS, readyFor, suits, type Purpose } from '../src/app/panels/finish-names'
import { usedText } from '../src/app/panels/value-commands'
import { finishLibrary } from '../src/library'
import { add, after, building, given, refusal, set } from './core-sample'

const ids = (elements: readonly Element[]) => elements.map(({ id }) => id).sort()
const get = (project: Project, id: string) => project.elements[id]!
const BLACK: Look = { name: 'Acier noir', pattern: 'metal', colour: '#2b2c2e' }
const withRailings = () => after(building(2), [
  ...['one', 'two'].map((id, i) => add('elements', { id, type: 'railing', storey: `S${i}`, path: { points: [[0, 1], [4, 1]] }, base: { level: `L${i}` }, height: given(1), style: 'bars' })),
  add('elements', { id: 'bay', type: 'opening', storey: 'S1', wall: 'south1', kind: 'glazed', position: given(5), width: given(3), sill: given(0), height: given(2.2) }),
])

test('a finish goes to one wall, to its storey, to its side, or to every external wall', () => {
  const project = building()
  const wall = [get(project, 'south0')]
  expect(ids(reached(project, wall, 'one'))).toEqual(['south0'])
  expect(ids(reached(project, wall, 'storey'))).toEqual(['east0', 'north0', 'south0', 'west0'])
  expect(ids(reached(project, wall, 'side'))).toEqual(['south0', 'south1', 'south2'])
  expect(reached(project, wall, 'all')).toHaveLength(12)
  expect(reached(project, [get(project, 'partition0')], 'all')).toHaveLength(3)
})

test('each external wall belongs to the façade that looks at it, and a partition to none', () => {
  const project = building()
  expect(['south0', 'north0', 'west0', 'east0', 'partition0'].map((id) => sideOf(project, get(project, id)))).toEqual(['south', 'north', 'west', 'east', null])
  expect(sideOf(project, get(project, 'window0'))).toBe('south')
})

test('all window frames take one colour at once, with the glazed walls and without the doors', () => {
  const project = withRailings()
  const next = after(project, dress(project, reached(project, [get(project, 'window0')], 'all'), ['finish'], BLACK))
  const id = Object.values(next.finishes).find(({ name }) => name === 'Acier noir')!.id
  const finishOf = (one: string) => (get(next, one) as Extract<Element, { type: 'opening' }>).finish
  expect(['window0', 'window1', 'bay', 'door0'].map(finishOf)).toEqual([id, id, id, undefined])
  expect(usedText(next, 'finishes', id)).toBe('2 fenêtres et 1 baie vitrée')
})

test('all doors, or all railings, take one colour at once', () => {
  const project = withRailings()
  expect(ids(reached(project, [get(project, 'door0')], 'all'))).toEqual(['door0', 'door1'])
  const next = after(project, dress(project, reached(project, [get(project, 'one')], 'all'), ['finish'], BLACK))
  expect(new Set(['one', 'two'].map((id) => (get(next, id) as Extract<Element, { type: 'railing' }>).finish)).size).toBe(1)
})

test('a finish that is already in the project is used again, and a new one is added once', () => {
  const project = building()
  const brick = project.finishes['brick']!
  const walls = [get(project, 'south0'), get(project, 'east0')]
  expect(after(project, dress(project, walls, ['finish'], brick)).finishes).toEqual(project.finishes)
  expect(Object.keys(after(project, dress(project, walls, ['finish'], BLACK)).finishes)).toHaveLength(2)
})

test('a wall without its own finish shows again that of its composition', () => {
  const project = building()
  const dressed = after(project, dress(project, [get(project, 'south0')], ['finish'], BLACK))
  const bare = after(dressed, dress(dressed, [get(dressed, 'south0')], ['finish'], null))
  expect(Object.hasOwn(bare.elements['south0'] as Wall, 'finish')).toBe(false)
  expect(refusal(project, dress(project, [get(project, 'south0')], ['finish'], null))).toBe('accepted')
})

test('a room takes a floor, then walls, and losing one leaves the other', () => {
  const project = building()
  const room = (from: Project) => get(from, 'living0') as Extract<Element, { type: 'room' }>
  const floor = after(project, dress(project, [room(project)], ['finishes', 'floor'], { name: 'Chêne', pattern: 'wood', colour: '#b98a55' }))
  const both = after(floor, dress(floor, [room(floor)], ['finishes', 'walls'], BLACK))
  expect(Object.keys(room(both).finishes!).sort()).toEqual(['floor', 'walls'])
  expect(Object.keys(room(after(both, dress(both, [room(both)], ['finishes', 'floor'], null))).finishes!)).toEqual(['walls'])
  // Nothing to take away from a room that has none.
  expect(dress(project, [room(project)], ['finishes', 'ceiling'], null)).toEqual([])
})

test('a finish in use is not removed, and the core says where it is', () => {
  expect(refusal(building(), [{ do: 'remove', from: 'finishes', id: 'brick' }])).toContain('Mur de façade')
  const project = after(building(), [set('brick', ['colour'], '#112233', 'finishes'), set('brick', ['name'], 'Brique bleue', 'finishes')])
  expect(project.finishes['brick']).toMatchObject({ name: 'Brique bleue', colour: '#112233' })
})

test('each purpose offers finishes of the library, and every material has a French name', () => {
  for (const purpose of ['facade', 'inside', 'floor', 'frame', 'pillar'] satisfies Purpose[]) expect(readyFor(purpose).length).toBeGreaterThan(3)
  expect(readyFor('facade').some(({ id }) => id === 'oak')).toBe(false)
  expect(suits('floor', { pattern: 'brick' })).toBe(false)
  expect(finishLibrary.every(({ pattern }) => PATTERNS[pattern])).toBe(true)
})
