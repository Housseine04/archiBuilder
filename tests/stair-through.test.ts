import { describe, expect, test } from 'vitest'
import type { Project } from '../src/core'
import { planDrawing, type Drawing } from '../src/draw'
import { add, done, given, set } from './core-sample'
import { drawn, segmentsOf } from './draw-reading'
import { at, box, house, path, shell, slab, stair } from './levels-house'

/**
 * Three storeys at 0,00, +2,90 and +5,80. One straight stair of 34 risers goes from the ground to the second floor without stopping:
 * 8,00 m long from x = 2 to x = 10, 1,00 m wide around y = 3, with a riser every 8 / 33 m.
 * It passes the first floor after 17 risers, at x = 6,12 m. The plan of that storey is cut 1,20 m higher, after 34 × 4,10 / 5,80 = 24,03 risers: at x = 7,83 m.
 */
const GOING = 8 / 33
const [ON_FLOOR, CUT] = [2 + 17 * GOING, 2 + ((34 * 4.1) / 5.8) * GOING]
const tower = (...holes: ReturnType<typeof box>[]): Project => house(
  add('levels', { id: 'top', name: 'R+2', elevation: given(5.8) }), add('storeys', { id: 'haut', name: 'R+2', order: 2, level: 'top' }),
  ...shell('ground'), ...shell('first', [0, 12], { storey: 'et', base: at('high'), top: at('top') }),
  slab('floor', box(-0.34, -0.34, 12.34, 6.34), at('high'), { storey: 'et', holes }),
  stair('long', path([2, 3], [10, 3]), { risers: given(34), to: at('top') }),
  // A railing of 0,05 m along the stair, from y = 3,445 to y = 3,495.
  add('elements', { id: 'rail', type: 'railing', storey: 'rdc', path: path([2, 3.47], [10, 3.47]), base: at('zero'), height: given(1), style: 'bars', stair: 'long' }),
)

/** The risers that a plan shows in some inks, by their number from the foot of the stair. */
const risers = (plan: Drawing, ...inks: Parameters<typeof segmentsOf>[1][]) => segmentsOf(plan, ...inks)
  .filter(([a, b]) => Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(Math.abs(a[1] - b[1]) - 1) < 1e-6 && Math.abs((a[1] + b[1]) / 2 - 3) < 1e-6)
  .map(([[x]]) => (x - 2) / GOING).filter((k) => Math.abs(k - Math.round(k)) < 1e-6).map(Math.round).sort((a, b) => a - b)

describe('a stair that passes a storey without stopping', () => {
  const plan = drawn(planDrawing(tower(), 'et'))

  test('is cut on the plan of that storey like one that leaves it', () => {
    // Riser 17 is at the floor, and riser 24 would double the break line, 8 mm of the building before it.
    expect(risers(plan, 'far-edge').filter((k) => k !== 17)).toEqual([18, 19, 20, 21, 22, 23])
    expect(new Set(risers(plan, 'above'))).toEqual(new Set([25, 26, 27, 28, 29, 30, 31, 32, 33]))
    // The break line goes 1,6 mm past each side of the stair: 0,08 m at 1:50.
    const across = segmentsOf(plan, 'edge').filter((ends) => ends.every(([x]) => Math.abs(x - CUT) < 1e-6)).flatMap((ends) => ends.map(([, y]) => y))
    expect(Math.min(...across)).toBeCloseTo(2.42, 6)
    expect(Math.max(...across)).toBeCloseTo(3.58, 6)
  })

  test('shows which way it goes up', () => {
    const tips = plan.marks.flatMap((mark) => (mark.kind === 'area' && mark.ink === 'level' && mark.rings[0]!.length === 3 ? [mark.rings[0]![0]!] : []))
    expect(tips).toHaveLength(1)
    expect(((tips[0]![0] - plan.origin[0]) * plan.scale) / 1000).toBeCloseTo(CUT, 6)
    // Its line starts where the stair comes out of the floor.
    const way = segmentsOf(plan, 'far-edge').filter((ends) => ends.every(([, y]) => Math.abs(y - 3) < 1e-6)).flat().map(([x]) => x)
    expect(Math.min(...way)).toBeCloseTo(ON_FLOOR, 6)
    expect(Math.max(...way)).toBeCloseTo(CUT, 6)
  })

  test('has nothing under the floor, except in a hole of that floor', () => {
    expect(segmentsOf(plan, 'edge', 'far-edge', 'above').filter((ends) => ends.some(([x, y]) => x > 1 && x < ON_FLOOR - 1e-6 && y > 2 && y < 4))).toEqual([])
    // A hole from x = 3 to the end of the stair: risers 5 to 16 are under the floor and in the hole.
    const open = drawn(planDrawing(tower(box(3, 2.5, 10.2, 3.5)), 'et'))
    expect(risers(open, 'far-edge')).toEqual([5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23])
  })

  /** From where to where the railing is drawn in one ink. */
  const railing = (drawing: Drawing, ink: Parameters<typeof segmentsOf>[1]) => {
    const xs = segmentsOf(drawing, ink).filter((ends) => ends.every(([, y]) => Math.abs(y - 3.495) < 1e-6)).flat().map(([x]) => x)
    return xs.length > 0 ? [Math.min(...xs), Math.max(...xs)] : []
  }
  const near = (...places: number[]) => places.map((place) => expect.closeTo(place, 4))

  test('has its railing beside it: from the floor to the cut, dashed above, and under the floor in a hole only', () => {
    expect(railing(plan, 'edge')).toEqual(near(ON_FLOOR, CUT))
    expect(railing(plan, 'above')).toEqual(near(CUT, 10))
    expect(railing(drawn(planDrawing(tower(box(3, 2.5, 10.2, 3.5)), 'et')), 'edge')).toEqual(near(3, CUT))
  })

  test('the plan of that storey changes with it and with its railing, also without a hole in the floor', () => {
    expect(done(tower(), [set('long', ['risers'], given(36))]).changed).toContain('plan:et')
    expect(done(tower(), [set('rail', ['style'], 'solid')]).changed).toContain('plan:et')
  })

  test('is whole on the plans of the storeys where it starts and where it ends', () => {
    const [ground, top] = ['rdc', 'haut'].map((storey) => drawn(planDrawing(tower(), storey)))
    // On the ground floor it is cut 1,20 m up, after 34 × 1,20 / 5,80 = 7,03 risers: riser 7 would double the break line.
    expect(risers(ground!, 'far-edge').at(-1)).toBe(6)
    expect(risers(top!, 'far-edge')).toHaveLength(34)
  })
})
