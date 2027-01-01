import { describe, expect, test } from 'vitest'
import type { Command } from '../src/core'
import { planDrawing } from '../src/draw'
import { add, given } from './core-sample'
import { drawn, lengthOf, segmentsOf, textsOf, type Dot } from './draw-reading'
import { at, box, gallery, house, limit, room, shell, slab } from './levels-house'

const isIn = ([x, y]: Dot, left: number, right: number) => x > left - 1e-6 && x < right + 1e-6 && y > -1e-6 && y < 6 + 1e-6

const pane = (id: string, position: number, sill: number): Command => add('elements', {
  id, type: 'opening', storey: 'rdc', wall: 'wall-south', kind: 'window', position: given(position), width: given(1), sill: given(sill), height: given(1.2),
})

describe('the plan of a mezzanine', () => {
  const upstairs = (...more: Command[]) => drawn(planDrawing(gallery(room('void', 'Vide sur séjour', [3, 3], { storey: 'et', use: 'void' }), ...more), 'et'))

  test('cuts the walls that come from the storey below, with the windows that are above its floor', () => {
    // The plane is at 2,90 + 1,20 = 4,10. Outside 2 × (12,68 + 6,68) = 38,72 and inside 2 × (12 + 6) = 36.
    expect(lengthOf(segmentsOf(upstairs(), 'cut'))).toBeCloseTo(74.72, 6)
    // A window from 3,80 to 5,00 takes 2 × 1,00 away and adds its two jambs of 0,34. Another one, from 0,90 to 2,10, is under the floor.
    const plan = upstairs(pane('high', 8, 3.8), pane('low', 2, 0.9))
    expect(lengthOf(segmentsOf(plan, 'cut'))).toBeCloseTo(74.72 - 2 + 0.68, 6)
    expect(segmentsOf(plan, 'opening', 'above').flat().filter(([x, y]) => x > 1.9 && x < 3.1 && y < 0)).toEqual([])
  })

  test('crosses the void, and writes its name without an area', () => {
    const plan = upstairs()
    const cross = segmentsOf(plan, 'far-edge').filter(([from, to]) => isIn(from, 0, 7) && isIn(to, 0, 7))
    // Two diagonals of 7 m by 6 m: 2 × √(49 + 36) = 18,44 m.
    expect(lengthOf(cross)).toBeCloseTo(2 * Math.sqrt(85), 6)
    const texts = textsOf(plan.marks, 'text', 'incomplete')
    expect(texts).toContain('Vide sur séjour')
    expect(texts.filter((text) => text.includes('m²') || text.includes('surface'))).toEqual(['30,00 m²'])
  })

  test('the hole of a void has one cross', () => {
    // Around the hole of 4 m by 3 m: 2 × √(16 + 9) = 10 m.
    const hole = (...more: Command[]) => drawn(planDrawing(house(...shell('wall'), slab('ground', box(-0.34, -0.34, 12.34, 6.34), at('zero'), { holes: [box(1, 1, 5, 4)] }), ...more), 'rdc'))
    const inside = (plan: ReturnType<typeof hole>) => segmentsOf(plan, 'far-edge').filter(([from, to]) => isIn(from, 1, 5) && isIn(to, 1, 5))
    expect(lengthOf(inside(hole()))).toBeCloseTo(10, 6)
    expect(lengthOf(inside(hole(room('void', 'Vide', [3, 3], { use: 'void' }))))).toBeCloseTo(10, 6)
  })
})

test('a limit is a line of dashes and dots, from wall to wall', () => {
  // Drawn 10 cm into the walls at both ends. Between them 6 m, or 120 mm at 1:50. Dash 5, gap 1,2, dot 0,5, gap 1,2: 7,9 mm.
  const plan = drawn(planDrawing(house(...shell('wall'), slab('ground', box(-0.34, -0.34, 12.34, 6.34), at('zero')), limit('line', [5, -0.1], [5, 6.1])), 'rdc'))
  const line = segmentsOf(plan, 'edge').filter(([from, to]) => Math.abs(from[0] - 5) < 1e-6 && Math.abs(to[0] - 5) < 1e-6)
  // 15 times a dash and a dot, which takes 118,5 mm, and a last dash of 1,5 mm.
  expect(line).toHaveLength(31)
  expect(lengthOf(line)).toBeCloseTo((15 * 5.5 + 1.5) * 0.05, 6)
  expect(line.flat().every((spot) => isIn(spot, 5, 5))).toBe(true)
})
