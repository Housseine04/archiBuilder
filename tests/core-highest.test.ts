import { expect, test } from 'vitest'
import { highestPoint } from '../src/core/highest'
import { add, after, building, given, set, unknown } from './core-sample'

/** Three storeys of 3.05 m. The top walls end 0.20 m under the level "Toiture": 3 × 3.05 - 0.20 = 8.95 m. */
const house = building()
const roof = (slopes: Record<number, unknown>, top: unknown = undefined) => add('elements', {
  id: 'roof', type: 'roof', storey: 'S2', assembly: 'floor', top: { level: 'L3', ...(top ? { offset: top } : {}) }, slopes, holes: [],
  outline: { points: [[0, 0], [10, 0], [10, 8], [0, 8]] },
})

test('the highest wall, or a higher roof, gives the height of the building', () => {
  expect(highestPoint(house)).toBe(8.95)
  expect(highestPoint(after(house, [roof({})]))).toBe(9.15)
  expect(highestPoint(after(house, [set('south2', ['top', 'offset'], given(0.4))]))).toBe(9.55)
})

test.each([
  ['a window', set('window2', ['sill'], given(7))],
  ['a window of unknown height', set('window2', ['height'], unknown)],
  ['a wall whose top is below its base', set('south0', ['top', 'offset'], given(-4))],
  ['an inside wall of unknown height, which stops under a floor', set('partition1', ['top', 'offset'], unknown)],
  ['a thickness that is not known', set('floor', ['layers', 0, 'thickness'], unknown, 'assemblies')],
])('%s changes nothing to it', (_, command) => {
  expect(highestPoint(after(house, [command]))).toBe(8.95)
})

test.each([
  ['a façade has no height yet', set('south1', ['top', 'offset'], unknown)],
  ['a roof has no height yet', roof({}, unknown)],
  // The ridge of a pitched roof is above its edges, and the core does not calculate it.
  ['nobody gives the ridge of a pitched roof', roof({ 0: given(30) })],
])('it is not known while %s', (_, command) => {
  expect(highestPoint(after(house, [command]))).toBeNull()
})

test('the ridge of a pitched roof counts as soon as it is given', () => {
  expect(highestPoint(after(house, [roof({ 0: given(30) })]), () => 12.4)).toBe(12.4)
})
