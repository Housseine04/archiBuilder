import { expect, test } from 'vitest'
import type { Element, Item, Opening, Project, Roof, Wall } from '../src/core/types'
import { heightOf, resolve } from '../src/core/values'
import { common, setAll, type Some } from '../src/app/panels/common'
import { directionAt, flipped, isSameSwing, swingsOf } from '../src/app/panels/door-swing'
import { alike, goesWith, kindsIn, removeAll, sharedValues, toKind, toStorey, turnRound } from '../src/app/panels/element-commands'
import { like, madeOf, replace, reshape, resize, sizeIn, sizeText } from '../src/app/panels/item-commands'
import { kindsText } from '../src/app/panels/words'
import { models, modelOf, sizeOf } from '../src/library'
import { wallShape } from '../src/plan'
import { add, after, building, given, refusal, set, unknown } from './core-sample'

const pick = <T extends Element>(project: Project, ...ids: string[]) => ids.map((id) => project.elements[id]) as unknown as Some<T>
const outline = (project: Project, id: string) => {
  const shape = wallShape(project, id)
  return shape.ok ? shape.outline.outer.map((point) => point.map((value) => Math.round(value * 1000) / 1000).join(' ')).sort() : null
}

test('what windows share is one value, and what differs is none', () => {
  const project = after(building(), [set('window1', ['width'], given(2))])
  const windows = pick<Opening>(project, 'window0', 'window1')
  expect(common(windows, (one) => one.sill)).toEqual({ value: given(0.9) })
  expect(common(windows, (one) => one.width)).toBeNull()
})

test('a window and a wall share no dimension, a window and a door share four', () => {
  const project = building()
  expect(sharedValues(pick(project, 'window0', 'south0'))).toEqual([])
  expect(sharedValues(pick(project, 'window0', 'door0')).map(({ at }) => at[0]).sort()).toEqual(['height', 'position', 'sill', 'width'])
})

test('a value given to several is only sent to those that do not have it yet', () => {
  const project = after(building(), [set('window1', ['panels'], 2)])
  const commands = setAll('elements', pick(project, 'window0', 'window1', 'window2'), ['panels'], 2)
  expect(commands.map((command) => command.do === 'set' && command.id)).toEqual(['window0', 'window2'])
})

test('a window turned into a door keeps its place, loses its panels, and how it opens is left to be chosen', () => {
  const project = after(building(), [set('window0', ['panels'], 2)])
  const door = after(project, toKind(pick<Opening>(project, 'window0'), 'door')).elements['window0'] as Opening
  expect(door).toMatchObject({ kind: 'door', position: given(1), width: given(1.5) })
  expect([door.panels, door.leaf]).toEqual([undefined, undefined])
})

test('a window turned into a passage loses what divides its glass', () => {
  const project = after(building(), [set('window0', ['mullions'], [given(0.5)]), set('window0', ['transoms'], [given(1)])])
  const passage = after(project, toKind(pick<Opening>(project, 'window0'), 'void')).elements['window0'] as Opening
  expect([passage.kind, passage.mullions, passage.transoms]).toEqual(['void', undefined, undefined])
  // A door can keep them: a fixed part beside it, and one above.
  expect(after(project, toKind(pick<Opening>(project, 'window0'), 'door')).elements['window0']).toMatchObject({ kind: 'door', mullions: [given(0.5)], transoms: [given(1)] })
})

test('a door turned into a window has no leaf any more', () => {
  const project = after(building(), [set('door0', ['leaf'], { hinge: 'start', side: 'left' })])
  expect((after(project, toKind(pick<Opening>(project, 'door0'), 'window')).elements['door0'] as Opening).leaf).toBeUndefined()
})

test('the six ways for a door to open are named as they are seen on the plan', () => {
  const project = building()
  // This partition is drawn from the bottom to the top of the plan, so its left is the left of the plan.
  const direction = directionAt(project, project.elements['door0'] as Opening)
  expect(direction).toBeCloseTo(90)
  expect(swingsOf(direction).map(({ name }) => name)).toEqual([
    'Charnières en bas, ouvre vers la gauche', 'Charnières en haut, ouvre vers la gauche', 'Deux battants, ouvre vers la gauche',
    'Charnières en bas, ouvre vers la droite', 'Charnières en haut, ouvre vers la droite', 'Deux battants, ouvre vers la droite',
  ])
  // The south wall goes to the right, so its left is the top of the plan.
  expect(swingsOf(0)[0]!.name).toBe('Charnières à gauche, ouvre vers le haut')
})

test('the names stay different whatever the direction of the wall', () => {
  for (let direction = -180; direction <= 180; direction += 15) expect(new Set(swingsOf(direction).map(({ name }) => name)).size).toBe(6)
})

test('every way for a door to open is accepted, and two leaves have no side for their hinges', () => {
  const project = building()
  for (const { leaf } of swingsOf(0)) expect(refusal(project, setAll('elements', pick(project, 'door0'), ['leaf'], leaf))).toBe('accepted')
  expect(isSameSwing({ hinge: 'start', side: 'left', double: true }, { hinge: 'end', side: 'left', double: true })).toBe(true)
  expect(isSameSwing({ hinge: 'start', side: 'left' }, { hinge: 'end', side: 'left' })).toBe(false)
  expect(flipped({ hinge: 'start', side: 'left' }, 'hinge')).toEqual({ hinge: 'end', side: 'left' })
  expect(flipped({ hinge: 'start', side: 'left' }, 'side')).toEqual({ hinge: 'start', side: 'right' })
})

test('a wall turned round stays where it is with its window, and its brick is on the other face', () => {
  const project = after(building(1), [set('south0', ['line'], 'left')])
  const wall = project.elements['south0'] as Wall
  const next = after(project, turnRound(project, wall))
  const turned = next.elements['south0'] as Wall
  expect([turned.path.points, turned.line]).toEqual([[[10, 0], [0, 0]], 'right'])
  expect(outline(next, 'south0')).toEqual(outline(project, 'south0'))
  // 10 m less 1 m and 1.50 m of window.
  expect(resolve(next, (next.elements['window0'] as Opening).position)).toBeCloseTo(7.5)
})

test('a partition taken to another storey stands on its floor and ends under its ceiling', () => {
  const project = building()
  const next = after(project, toStorey(project, pick(project, 'partition0'), project.storeys['S1']!) as never)
  const wall = next.elements['partition0'] as Wall
  expect([wall.storey, heightOf(next, wall.base)]).toEqual(['S1', 3.05])
  expect(heightOf(next, wall.top)).toBeCloseTo(5.9)
  // Its door goes with it.
  expect(next.elements['door0']!.storey).toBe('S1')
})

test('an element whose level has no counterpart is not moved, and the reason names the level', () => {
  const project = after(building(), [add('levels', { id: 'low', name: 'Muret', elevation: given(1) }), set('partition0', ['top'], { level: 'low' })])
  expect(toStorey(project, pick(project, 'partition0'), project.storeys['S1']!)).toMatch(/« Muret ».*« R\+1 »/)
})

test('a wall is removed with its openings, which are said before', () => {
  const project = building()
  const walls = pick(project, 'partition0', 'door0', 'partition1')
  // The door of the ground floor is selected itself, the other one goes with its wall.
  expect(goesWith(project, walls)).toBe('1 porte')
  const next = after(project, removeAll(walls))
  expect(['partition0', 'door0', 'partition1', 'door1'].filter((id) => next.elements[id])).toEqual([])
})

test('what a frame took is narrowed to one kind of things, and then shows what this kind has', () => {
  const project = building()
  expect(kindsIn(pick(project, 'south0', 'east0', 'partition0', 'slab0', 'living0', 'bedroom0'))).toEqual([
    { name: 'les 2 murs extérieurs', ids: ['south0', 'east0'] }, { name: 'le mur intérieur', ids: ['partition0'] }, { name: 'la dalle', ids: ['slab0'] }, { name: 'les 2 pièces', ids: ['living0', 'bedroom0'] },
  ])
  expect(kindsIn(pick(project, 'south0', 'east0'))).toEqual([])
})

test('the elements of the same kind are found on the storey, then everywhere', () => {
  const project = building()
  expect(alike(project, pick(project, 'window1'), 'storey')).toEqual(['window1'])
  // Doors are openings too, but not windows.
  expect(alike(project, pick(project, 'window1'), 'all')).toEqual(['window1', 'window0', 'window2'])
  expect(kindsText(pick(project, 'south0', 'east0', 'window0'))).toBe('2 murs et 1 fenêtre')
})

test('a roof takes a slope on one edge and becomes flat again', () => {
  const project = after(building(1), [add('elements', { id: 'roof', type: 'roof', storey: 'S0', outline: { points: [[0, 0], [10, 0], [10, 8], [0, 8]] }, holes: [], assembly: 'floor', slopes: {}, top: { level: 'L1' } })])
  const next = after(project, setAll('elements', pick(project, 'roof'), ['slopes', 2], given(35)))
  expect((next.elements['roof'] as Roof).slopes).toEqual({ 2: given(35) })
  expect((after(next, setAll('elements', pick(next, 'roof'), ['slopes', 2], null)).elements['roof'] as Roof).slopes).toEqual({})
  expect(refusal(project, setAll('elements', pick(project, 'roof'), ['slopes', 2], given(0)))).not.toBe('accepted')
})

const sofa = models.find(({ variants }) => variants.length > 1)!
const withItem = (more: Partial<Item> = {}) => after(building(1), [add('elements', { id: 'item', type: 'item', storey: 'S0', model: sofa.id, at: [5, 4], rotation: 0, ...more })])
const item = (project: Project) => project.elements['item'] as Item

test('an object takes the width that is typed and keeps its depth and height', () => {
  const project = withItem()
  const [width, depth, height] = sizeOf(sofa)
  const next = after(project, resize([item(project)], 0, width * 1.5))
  expect(sizeIn(item(next))!.map((one) => Math.round(one * 1000))).toEqual([width * 1.5, depth, height].map((one) => Math.round(one * 1000)))
  // Back to its own width, it has no scale of its own any more.
  expect(item(after(next, resize([item(next)], 0, width))).scale).toBeUndefined()
})

test('another shape of the same object keeps only the sizes that the architect gave', () => {
  const other = sofa.variants[1]!.id
  const project = withItem()
  const next = after(project, resize([item(project)], 1, 1.11))
  const shaped = item(after(next, reshape([item(next)], other)))
  const natural = sizeOf(sofa, other)
  const [width, depth, height] = sizeIn(shaped)!
  expect([shaped.variant, depth]).toEqual([other, 1.11])
  expect([width, height]).toEqual([expect.closeTo(natural[0], 6), expect.closeTo(natural[2], 6)])
})

test('another object at the same place comes in its own size', () => {
  const project = withItem({ scale: [2, 1, 1], variant: sofa.variants[1]!.id, colour: '#336655' })
  const other = models.find(({ id }) => id !== sofa.id)!
  const next = item(after(project, replace([item(project)], other.id)))
  expect(next).toMatchObject({ model: other.id, at: [5, 4], colour: '#336655' })
  expect([next.scale, next.variant]).toEqual([undefined, undefined])
  expect(sizeIn(next)).toEqual([...sizeOf(modelOf(other.id)!)])
})

test('furniture kept in the library comes back the same in another project', () => {
  const made = madeOf(item(withItem({ scale: [1.2, 1, 1], variant: sofa.variants[1]!.id, colour: '#336655' })))
  const project = withItem()
  const next = after(project, like([item(project)], made))
  expect(madeOf(item(next))).toEqual(made)
  expect(sizeText(made)).toMatch(/^\d,\d+ × \d,\d+ m$/)
})

test('a dimension that is not known stays a question and is not filled in', () => {
  const project = after(building(), [set('window0', ['width'], unknown)])
  expect(common(pick<Opening>(project, 'window0'), (one) => resolve(project, one.width) ?? null)).toEqual({ value: null })
})
