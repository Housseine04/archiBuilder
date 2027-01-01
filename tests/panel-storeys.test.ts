import { expect, test } from 'vitest'
import { storeysOf } from '../src/core/storeys'
import { clean, find, heightOf, known } from '../src/core/values'
import type { Element, Project, Wall } from '../src/core/types'
import { addStorey, contentsText, copyStorey, giveHeight, heightOfStorey, levelsToChoose, nextName, removeStorey } from '../src/app/panels/storey-commands'
import { add, after, building, given, refusal, set, unknown } from './core-sample'

const at = (project: Project, level: string) => known(project.levels[level]!.elevation)
const on = (project: Project, storey: string) => Object.values(project.elements).filter((element) => element.storey === storey)
const topOf = (project: Project, id: string) => heightOf(project, (project.elements[id] as Wall).top)
const NEW = { height: null, liftsRoof: false, copies: null } as const

test('a new height for the middle storey lifts what stands above it and nothing below', () => {
  const project = building()
  const storey = project.storeys['S1']!
  expect(heightOfStorey(project, storey)).toBe(3.05)
  const next = after(project, giveHeight(project, storey, 3.25) as never)
  // 3.05 + 3.25 = 6.30, and the top goes up by the same 20 cm: 9.15 + 0.20 = 9.35.
  expect(['L0', 'L1', 'L2', 'L3'].map((level) => at(next, level))).toEqual([0, 3.05, 6.3, 9.35])
  expect(heightOfStorey(next, next.storeys['S2']!)).toBe(3.05)
})

test('the height of a storey whose floor is not known asks for that floor first', () => {
  const project = after(building(), [set('L1', ['elevation'], unknown, 'levels')])
  expect(giveHeight(project, project.storeys['S1']!, 3)).toBe("Donnez d'abord la hauteur du niveau « R+1 ».")
})

test('a storey added above stands where the building ended, which ends higher', () => {
  const project = building()
  expect(nextName(project, 'above')).toBe('R+3')
  const next = after(project, addStorey(project, { ...NEW, side: 'above', name: 'R+3', height: 2.8 }))
  const added = storeysOf(next).at(-1)!
  // The building ended at 9.15, so the new floor is there and the roof at 9.15 + 2.80 = 11.95.
  expect(at(next, added.level)).toBe(9.15)
  expect(next.levels[added.level]!.name).toBe('R+3')
  expect(heightOfStorey(next, added)).toBe(2.8)
  expect(Object.values(next.levels).find(({ name }) => name === 'Toiture')!.elevation).toMatchObject({ value: 11.95 })
  // Nothing that was drawn moved.
  expect(topOf(next, 'south2')).toBe(topOf(project, 'south2'))
})

test('without a height, the end of the new storey becomes a question and no usual height is put in its place', () => {
  const project = building()
  const next = after(project, addStorey(project, { ...NEW, side: 'above', name: 'R+3' }))
  expect(heightOfStorey(next, storeysOf(next).at(-1)!)).toBeNull()
  expect(Object.values(next.levels).find(({ name }) => name === 'Toiture')!.elevation).toEqual({ status: 'unknown' })
})

test('a basement goes below the ground floor, which stays at zero', () => {
  const project = building()
  const name = nextName(project, 'below')
  const next = after(project, addStorey(project, { ...NEW, side: 'below', name, height: 2.5 }))
  const [basement] = storeysOf(next)
  expect([basement!.order, at(next, basement!.level), at(next, 'L0')]).toEqual([-1, -2.5, 0])
})

test('a storey added with the plan of another has its walls up to its own ceiling', () => {
  const project = building()
  const next = after(project, addStorey(project, { ...NEW, side: 'above', name: 'R+3', height: 2.8, copies: 'S2' }))
  const added = on(next, storeysOf(next).at(-1)!.id)
  expect(added).toHaveLength(on(project, 'S2').length)
  const walls = added.filter((element): element is Wall => element.type === 'wall')
  // Under the slab at 11.95, 20 cm lower.
  for (const wall of walls) expect([heightOf(next, wall.base), heightOf(next, wall.top)]).toEqual([9.15, 11.75])
})

test('the roof goes up with the new storey only when it is asked', () => {
  const project = after(building(), [add('elements', { id: 'roof', type: 'roof', storey: 'S2', outline: { points: [[0, 0], [10, 0], [10, 8]] }, holes: [], slopes: {}, assembly: 'floor', top: { level: 'L3' } })])
  const heights = [true, false].map((liftsRoof) => {
    const next = after(project, addStorey(project, { ...NEW, side: 'above', name: 'R+3', height: 3, liftsRoof }))
    return heightOf(next, (next.elements['roof'] as Extract<Element, { type: 'roof' }>).top)
  })
  expect(heights).toEqual([12.15, 9.15])
})

test('the removal of a storey says what goes with it, and takes exactly that', () => {
  const project = building()
  expect(contentsText(project, 'S1')).toBe('5 murs, 2 pièces, 1 dalle, 1 fenêtre et 1 porte')
  const next = after(project, removeStorey(project, project.storeys['S1']!))
  expect([on(next, 'S0').length, on(next, 'S1').length, on(next, 'S2').length]).toEqual([10, 0, 10])
  // The walls below still go up to this level, so it stays.
  expect(next.levels['L1']).toBeDefined()
})

test('a level that no other storey needs leaves with its storey', () => {
  const project = building()
  const next = after(project, addStorey(project, { ...NEW, side: 'below', name: 'Sous-sol', height: 2.5 }))
  const basement = storeysOf(next)[0]!
  expect(after(next, removeStorey(next, basement)).levels).toEqual(project.levels)
})

test('a storey is copied onto an empty one, and the original keeps its heights', () => {
  const project = after(building(), removeStorey(building(), building().storeys['S1']!))
  const empty = after(project, [add('storeys', { id: 'S1', name: 'R+1', order: 1, level: 'L1' })])
  const next = after(empty, copyStorey(empty, 'S0', 'S1'))
  expect(contentsText(next, 'S1')).toBe(contentsText(project, 'S0'))
  const walls = on(next, 'S1').filter((element): element is Wall => element.type === 'wall')
  // From 3.05 up to 6.10 less 20 cm.
  expect([heightOf(next, walls[0]!.base), clean(heightOf(next, walls[0]!.top)!)]).toEqual([3.05, 5.9])
  expect(next.elements['south0']).toEqual(project.elements['south0'])
})

test('a level without a certain counterpart is asked, and the copies follow the chosen one', () => {
  // The parapet stands on its own level, 40 cm above the roof.
  const project = after(building(), [
    add('levels', { id: 'parapet', name: 'Acrotère', elevation: given(9.55) }),
    add('levels', { id: 'low', name: 'Muret', elevation: given(4.05) }),
    add('elements', { id: 'edge', type: 'wall', storey: 'S2', path: { points: [[0, 0], [10, 0]] }, line: 'centre', external: true, assembly: 'facade', base: { level: 'L2' }, top: { level: 'parapet' } }),
  ])
  const open = levelsToChoose(project, 'S2', 'S0').map(({ name }) => name)
  expect(open).toContain('Acrotère')
  expect(refusal(project, copyStorey(project, 'S2', 'S0'))).not.toBe('accepted')
  const levels = Object.fromEntries(levelsToChoose(project, 'S2', 'S0').map(({ id }) => [id, id === 'parapet' ? 'low' : 'L1']))
  const next = after(project, copyStorey(project, 'S2', 'S0', { levels }))
  const copy = on(next, 'S0').find((element) => element.type === 'wall' && element.top.level === 'low') as Wall
  expect([heightOf(next, copy.base), heightOf(next, copy.top)]).toEqual([0, 4.05])
  expect(find(next.elements, 'edge')).toEqual(project.elements['edge'])
})
