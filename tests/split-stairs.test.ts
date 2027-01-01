import { describe, expect, test } from 'vitest'
import { outputs, type Command, type Project } from '../src/core'
import { planDrawing } from '../src/draw'
import { projectRooms } from '../src/project'
import { add, after, given, set } from './core-sample'
import { drawn, segmentsOf, type Dot } from './draw-reading'
import { at, box, choose, house, path, room, shell, slab, stair } from './levels-house'

/**
 * A split level: the left half at 0,00, the right one at −1,40 and +1,40. A stair of 8 risers goes from the lower right half to the left
 * one, 2,00 m by 1,00 m, and the floor at +1,40 has a hole of the same size over it.
 */
const split = (...more: Command[]): Project => house(
  add('levels', { id: 'low', name: 'Cave', elevation: given(-1.4) }), add('storeys', { id: 'cave', name: 'Cave', order: -1, level: 'low' }),
  add('levels', { id: 'middle', name: 'Demi', elevation: given(1.4) }), add('storeys', { id: 'demi', name: 'Demi', order: 1, level: 'middle' }),
  ...shell('left', [0, 6]).filter((_, i) => i !== 1), slab('left', box(-0.34, -0.34, 6, 6.34), at('zero')), room('sejour', 'Séjour', [3, 3]),
  ...shell('right', [6, 12], { storey: 'demi', base: at('middle'), top: at('middle', 2.9) }).filter((_, i) => i !== 3),
  slab('right', box(6, -0.34, 12.34, 6.34), at('middle'), { storey: 'demi', holes: [box(6.5, 2.5, 8.5, 3.5)] }), room('bureau', 'Bureau', [10, 3], { storey: 'demi' }),
  stair('climb', path([8.5, 3], [6.5, 3]), { storey: 'cave', risers: given(8), from: at('low'), to: at('zero') }), ...more)

const areaOf = (project: Project) => projectRooms(project).get('bureau')!.area

describe('the hole over a stair that serves the other half of a split level', () => {
  test('counts as the place of a stair in the area of its room', () => {
    // 6 × 6 = 36 m², and 2 × 1 = 2 m² for the hole.
    expect(areaOf(split(choose('stairsInRooms', true)))).toBeCloseTo(36, 6)
    expect(areaOf(split(choose('stairsInRooms', false)))).toBeCloseTo(34, 6)
  })

  test('is a question while the rule is not chosen', () => {
    expect(projectRooms(split()).get('bureau')!.undecided).toEqual(['stairsInRooms'])
  })

  test('is not one over a stair that ends far lower', () => {
    // At −0,80 the arrival is 2,20 m under the floor: nothing says what this hole is for.
    expect(areaOf(split(choose('stairsInRooms', false), set('climb', ['to'], at('low', 0.6))))).toBeCloseTo(36, 6)
  })

  /** The lines of the plan at +1,40 that are inside the hole, its edges left out. */
  const inHole = (project: Project) => {
    const isIn = ([x, y]: Dot) => x > 6.51 && x < 8.49 && y > 2.49 && y < 3.51
    return segmentsOf(drawn(planDrawing(project, 'demi')), 'far-edge', 'edge').filter((line) => line.every(isIn))
  }

  test('shows the steps under it on the plan', () => {
    const across = inHole(split()).filter(([a, b]) => Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) > 0.9)
    // 8 risers over 2,00 m: one every 2 / 7 m. The first and the last one are on the edges of the hole.
    expect(across.map(([[x]]) => Math.round(x * 1000) / 1000).sort()).toEqual([1, 2, 3, 4, 5, 6].map((i) => Math.round((6.5 + (2 * i) / 7) * 1000) / 1000))
  })

  test('has a cross when nothing rises under it', () => {
    const project = after(split(), [{ do: 'remove', from: 'elements', id: 'climb' }])
    // Two diagonals of √(2² + 1²) m, drawn from corner to corner.
    const diagonals = segmentsOf(drawn(planDrawing(project, 'demi')), 'far-edge').filter(([a, b]) => Math.abs(Math.hypot(a[0] - b[0], a[1] - b[1]) - Math.sqrt(5)) < 1e-6)
    expect(diagonals).toHaveLength(2)
  })

  test('is drawn and counted again when this stair changes', () => {
    const before = split(choose('stairsInRooms', false))
    const [old, now] = [outputs(before), outputs(after(before, [set('climb', ['risers'], given(9))]))]
    expect(now.get('plan:demi')).not.toBe(old.get('plan:demi'))
  })
})
