import { expect, test } from 'vitest'
import type { Assembly, Project, Wall } from '../src/core/types'
import { known, resolve } from '../src/core/values'
import { addAssembly, copyAssembly, dropIndex, facing, moved, outerEnd, ownAssembly, setLayers, totalOf, useOf } from '../src/app/panels/assembly-commands'
import { bandsOf } from '../src/app/panels/layers-picture'
import { addGlobal, addLevel, giveTo, share, usedText, valueOf } from '../src/app/panels/value-commands'
import { add, after, building, given, refusal, set } from './core-sample'

const names = (project: Project, id: string) => project.assemblies[id]!.layers.map(({ name }) => name)
const facade = (project: Project): Assembly => project.assemblies['facade']!

test('a parapet level is added, and can go as long as nothing follows it', () => {
  const project = after(building(), [addLevel('parapet', 'Acrotère', 9.55)])
  expect(known(project.levels['parapet']!.elevation)).toBe(9.55)
  expect(usedText(project, 'levels', 'parapet')).toBeNull()
  expect(after(project, [{ do: 'remove', from: 'levels', id: 'parapet' }]).levels).toEqual(building().levels)
})

test('a level without a height is a question', () => {
  expect(after(building(), [addLevel('parapet', 'Acrotère', null)]).levels['parapet']!.elevation).toEqual({ status: 'unknown' })
})

test('what is used says by what, and the core refuses to remove it in its own words', () => {
  const project = building()
  expect(usedText(project, 'globals', 'door-height')).toBe('3 portes')
  expect(refusal(project, [{ do: 'remove', from: 'globals', id: 'door-height' }])).toMatch(/porte/)
  expect(usedText(project, 'globals', 'insulation')).toBe('la composition « Mur de façade »')
})

test('more than two compositions are counted instead of named', () => {
  const layers = facade(building()).layers
  const project = after(building(), ['Garage', 'Abri'].map((name) => add('assemblies', { id: name, name, layers })))
  expect(usedText(project, 'globals', 'insulation')).toBe('3 compositions')
})

test('a value is shared from one window, then followed by another', () => {
  const project = after(building(), share('sill', 'Allège', 'm', given(0.9), [{ in: 'elements', id: 'window0' }], ['sill']))
  const next = after(project, [...giveTo([{ in: 'elements', id: 'window1' }], ['sill'], { global: 'sill' }), set('sill', ['value'], given(1), 'globals')])
  const sills = ['window0', 'window1', 'window2'].map((id) => resolve(next, (next.elements[id] as Extract<Project['elements'][string], { type: 'opening' }>).sill))
  // The third one never followed it.
  expect(sills).toEqual([1, 1, 0.9])
  const left = after(next, [...giveTo([{ in: 'elements', id: 'window0' }, { in: 'elements', id: 'window1' }], ['sill'], valueOf(1)), { do: 'remove', from: 'globals', id: 'sill' }])
  expect(left.globals['sill']).toBeUndefined()
})

test('a shared angle is refused where a length is needed', () => {
  const project = after(building(), [addGlobal('slope', 'Pente', 'deg', given(30))])
  expect(refusal(project, giveTo([{ in: 'elements', id: 'window0' }], ['sill'], { global: 'slope' }))).not.toBe('accepted')
})

test('a new composition has one layer whose thickness is asked', () => {
  const project = after(building(), [addAssembly('wood', 'Mur en bois')])
  expect(project.assemblies['wood']!.layers).toEqual([{ name: 'Mur en bois', role: 'structure', thickness: { status: 'unknown' } }])
  expect(totalOf(project, project.assemblies['wood']!)).toBeNull()
})

test('the total follows the shared value of a layer', () => {
  const project = building()
  // 19 + 16 + 5 = 40 cm, then 19 + 20 + 5 = 44 cm.
  expect(totalOf(project, facade(project))).toBeCloseTo(0.4)
  const next = after(project, [set('insulation', ['value'], given(0.2), 'globals')])
  expect(totalOf(next, facade(next))).toBeCloseTo(0.44)
})

test('a duplicate is changed without the original', () => {
  const project = after(building(), [copyAssembly('copy', facade(building()))])
  const next = after(project, setLayers('copy', project.assemblies['copy']!.layers.slice(1)))
  expect([next.assemblies['copy']!.name, names(next, 'copy'), names(next, 'facade')]).toEqual(['Mur de façade, copie', ['Isolant', 'Parement'], ['Bloc', 'Isolant', 'Parement']])
})

test('a composition cannot lose its last layer', () => {
  expect(refusal(building(), setLayers('light', []))).not.toBe('accepted')
})

test('a wall that takes its own composition leaves the others as they are', () => {
  const project = building()
  const next = after(project, ownAssembly(facade(project), { id: 'south0' }, 'Façade sud'))
  const own = next.assemblies[(next.elements['south0'] as Wall).assembly]!
  expect([own.name, own.layers]).toEqual(['Mur de façade, Façade sud', facade(project).layers])
  expect((next.elements['east0'] as Wall).assembly).toBe('facade')
})

test('a dragged layer passes a neighbour once it covers half of it', () => {
  const rows = [60, 60, 120, 60]
  expect([0, 29, 31, 89, 119, 121, 400].map((by) => dropIndex(rows, 0, by))).toEqual([0, 0, 1, 1, 1, 2, 3])
  // Upwards from the last: half of 120 first, then half of 60.
  expect([-59, -61, -151, -400].map((by) => dropIndex(rows, 3, by))).toEqual([3, 2, 1, 0])
  expect(moved(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd'])
  expect(moved(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c'])
})

test('a wall drawn with the inside on its left turns its last layer outdoors, and its first when drawn the other way', () => {
  const project = after(building(1), [set('north0', ['path'], { points: [[0, 8], [10, 8]] })])
  const wall = (id: string) => project.elements[id] as Wall
  expect([outerEnd(project, wall('south0')), outerEnd(project, wall('north0')), outerEnd(project, wall('partition0'))]).toEqual(['last', 'first', null])
  const { first, last } = facing(project, 'facade')
  expect([first.map(({ id }) => id), last.map(({ id }) => id).sort()]).toEqual([['north0'], ['east0', 'south0', 'west0']])
})

test('a composition is known for a wall or for a floor by what uses it', () => {
  const project = after(building(), [addAssembly('wood', 'Mur en bois')])
  expect(['facade', 'floor', 'wood'].map((id) => useOf(project, id))).toEqual(['wall', 'plate', null])
})

test('the picture of a composition is to scale, and a thin sheet stays visible', () => {
  // Four units each, then the 32 that are left shared as 1 to 3.
  expect(bandsOf([0.1, 0.3], 40).map(Math.round)).toEqual([12, 28])
  const [sheet] = bandsOf([0.0002, 0.4], 340)
  expect(sheet).toBeGreaterThan(4)
  expect(bandsOf([undefined, 0.2, 0.4], 100).reduce((sum, one) => sum + one, 0)).toBeCloseTo(100)
})
