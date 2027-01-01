import { describe, expect, test } from 'vitest'
import { areaAfter, stepIn } from '../src/app/details/area-effect'
import { roomsBeside } from '../src/app/details/limit'
import { presentationCommands } from '../src/app/details/presentation'
import { pierce, togetherWith, unpierced } from '../src/app/details/void-floor'
import type { Command, Limit, Point, Project, Room, Slab } from '../src/core'
import { areaOf } from '../src/core/geometry'
import { projectRooms } from '../src/plan'
import { after, given } from './core-sample'
import { at, box, choose, house, limit, path, room, shell, slab, stair, wall } from './levels-house'

const roomOf = (project: Project, id: string) => project.elements[id] as Room
const shapeOf = (project: Project, id: string) => projectRooms(project).get(id)!

describe('a duct', () => {
  const partition = (id: string, from: Point, to: Point) => wall(id, from, to, { assembly: 'thin', line: 'centre', external: false })
  /** Partitions of 0,10 m, on the axes of a rectangle of 1 m by 2 m. */
  const duct = (...more: Command[]) => house(
    ...shell('wall'), slab('ground', box(-0.34, -0.34, 12.34, 6.34), at('zero')),
    partition('south', [6, 2], [7, 2]), partition('east', [7, 2], [7, 4]), partition('north', [7, 4], [6, 4]), partition('west', [6, 4], [6, 2]),
    room('gaine', 'Gaine', [6.5, 3], { use: 'void' }), ...more)

  test('has no area, and its floor can be opened between its walls', () => {
    const project = duct()
    const { area, boundary } = shapeOf(project, 'gaine')
    expect(area).toBeNull()
    const slabs = unpierced(project, roomOf(project, 'gaine'))
    expect(slabs.map(({ id }) => id)).toEqual(['ground'])
    expect(togetherWith(project, roomOf(project, 'gaine'), boundary!)).toBe(false)
    const open = after(project, pierce(slabs, boundary!))
    const [hole] = (open.elements['ground'] as Slab).holes
    // Between the faces: 1.00 − 0.10 = 0.90 by 2.00 − 0.10 = 1.90, which is 1.71 m².
    expect(Math.abs(areaOf(hole!))).toBeCloseTo(1.71, 6)
    expect(unpierced(open, roomOf(open, 'gaine'))).toEqual([])
  })

  test('a void that nothing separates from a room would take the floor of this one away', () => {
    const project = house(...shell('wall'), slab('ground', box(-0.34, -0.34, 12.34, 6.34), at('zero')), room('sejour', 'Séjour', [2, 3]), room('vide', 'Vide', [9, 3], { use: 'void' }))
    expect(togetherWith(project, roomOf(project, 'vide'), shapeOf(project, 'vide').boundary!)).toBe(true)
  })
})

describe('the two choices on the areas', () => {
  test('a stair asks whether its place counts, with both areas', () => {
    const project = house(...shell('wall'), slab('ground', box(-0.34, -0.34, 12.34, 6.34), at('zero')), room('sejour', 'Séjour', [3, 4.5]), stair('stair', path([2, 1], [7, 1])))
    expect(shapeOf(project, 'sejour').undecided).toEqual(['stairsInRooms'])
    // 12 × 6 = 72 m², and the stair is 5 m long and 1 m wide.
    expect(areaAfter(project, 'sejour', [choose('stairsInRooms', true)])).toBeCloseTo(72, 6)
    expect(areaAfter(project, 'sejour', [choose('stairsInRooms', false)])).toBeCloseTo(67, 6)
  })

  test('a step in the floor is said with its height, and nothing is asked without one', () => {
    const halves = (low: number) => house(
      ...shell('wall'), slab('west', box(-0.34, -0.34, 7, 6.34), at('zero', low)), slab('east', box(7, -0.34, 12.34, 6.34), at('zero')),
      room('sejour', 'Séjour', [3, 3]), room('cuisine', 'Cuisine', [9, 3]))
    const project = halves(-0.45)
    expect(shapeOf(project, 'sejour').undecided).toEqual(['roomStep'])
    expect(stepIn(project, shapeOf(project, 'sejour'))).toBe(0.45)
    // At 0.45 and under, they are two rooms: 7 × 6 and 5 × 6. Above, one of 12 × 6.
    expect(areaAfter(project, 'sejour', [choose('roomStep', given(0.45))])).toBeCloseTo(42, 6)
    expect(areaAfter(project, 'sejour', [choose('roomStep', given(0.5))])).toBeCloseTo(72, 6)
    expect(shapeOf(halves(0), 'sejour').undecided ?? []).toEqual([])
    expect(stepIn(halves(0), shapeOf(halves(0), 'sejour'))).toBeUndefined()
  })
})

test('a limit names the rooms on its two sides', () => {
  const project = house(...shell('wall'), slab('ground', box(-0.34, -0.34, 12.34, 6.34), at('zero')), room('sejour', 'Séjour', [2, 3]), room('cuisine', 'Cuisine', [9, 3]), limit('edge', [5, 0], [5, 6]))
  const [left, right] = roomsBeside(project, project.elements['edge'] as Limit, projectRooms(project))
  // Going up, the left is the west: 5 × 6 = 30 m², and 7 × 6 = 42 m² in the east.
  expect([left!.id, left!.area, right!.id, right!.area]).toEqual(['sejour', 30, 'cuisine', 42])
})

test('a version to be shown keeps the rest of the style, and the working version comes back as it was', () => {
  const plain = house()
  const shown = after(plain, presentationCommands(plain, true))
  expect(shown.settings.style).toEqual({ presentation: true })
  expect(after(shown, presentationCommands(shown, false)).settings).toEqual(plain.settings)
  const styled = after(plain, [choose('style', { font: 'serif' })])
  const both = after(styled, presentationCommands(styled, true))
  expect(both.settings.style).toEqual({ font: 'serif', presentation: true })
  expect(after(both, presentationCommands(both, false)).settings).toEqual(styled.settings)
})
