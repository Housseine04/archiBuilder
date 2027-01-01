import { describe, expect, test } from 'vitest'
import type { Project } from '../src/core'
import { differences, outputs } from '../src/core/outputs'
import { projectRooms } from '../src/plan'
import { after, given, set } from './core-sample'
import { inFrom, pitched, roofed, unknown } from './roofed-house'

/** Inside its walls the attic is 9.60 m long and 5.60 m wide. */
const attic = (project: Project) => projectRooms(project).get('attic-room')!

describe('the area of a room under the slopes of a roof', () => {
  test('counts where the ceiling is at least as high as the architect says', () => {
    const { area, under, boundary } = attic(roofed())
    // At 1.80 m over the floor the ceiling is 1.80 - 0.717 = 1.083 m from the eaves, on both sides of 6.00 m.
    expect(area).toBeCloseTo(9.6 * (6 - 2 * inFrom(1.8)), 6)
    expect(under!.lines.map(([from]) => from[1]).sort((a, b) => a - b)).toEqual([expect.closeTo(inFrom(1.8), 6), expect.closeTo(6 - inFrom(1.8), 6)])
    // The room itself still goes from wall to wall.
    expect(boundary!.outer.map(([, y]) => y)).toContain(0.2)
  })

  test('follows the height that is given', () => {
    expect(attic(roofed([pitched()], { headroom: given(2.2) })).area).toBeCloseTo(9.6 * (6 - 2 * inFrom(2.2)), 6)
    // The ceiling is 0.917 m high along the walls: everything counts.
    expect(attic(roofed([pitched()], { headroom: given(0.9) }))).toMatchObject({ area: expect.closeTo(9.6 * 5.6, 6) })
  })

  test('is not known while this height is not given, and only where a slope is seen', () => {
    const project = roofed([pitched()], { headroom: unknown })
    expect(attic(project)).toMatchObject({ area: null, under: { needsHeadroom: true, waitsFor: [] } })
    expect(projectRooms(project).get('ground-room')!.area).toBeCloseTo(9.6 * 5.6, 6)
    // Its underside is at 3.90 - 0.20 = 3.70 m, lower than the slopes everywhere.
    const flat = pitched({ id: 'flat', name: 'Toit plat', slopes: {}, top: { level: 'attic', offset: given(0.9) } })
    expect(attic(roofed([pitched(), flat], { headroom: unknown })).area).toBeCloseTo(9.6 * 5.6, 6)
  })

  test('waits for a roof whose slope is unknown', () => {
    expect(attic(roofed([pitched({ slopes: { 0: given(45), 2: unknown } })]))).toMatchObject({ area: null, under: { needsHeadroom: false, waitsFor: ['roof'] } })
  })

  test('a flat roof changes nothing to it', () => {
    const room = attic(roofed([pitched({ slopes: {}, top: { level: 'attic', offset: given(4) } })], { headroom: unknown }))
    expect(room.area).toBeCloseTo(9.6 * 5.6, 6)
    expect(room.under).toBeUndefined()
  })
})

describe('what has to be calculated again', () => {
  test('a slope changes the roof plan, the plan and the room under it', () => {
    const project = roofed()
    expect(differences(project, after(project, [set('roof', ['slopes', 0], given(40))]))).toEqual(expect.arrayContaining(['roof-plan', 'plan:attic', 'room:attic-room', 'solid:roof']))
    expect(differences(project, after(project, [set('ground-0', ['assembly'], 'floor')]))).not.toContain('room:attic-room')
  })

  test('a building without slopes has no roof plan', () => {
    expect([...outputs(roofed([pitched({ slopes: {} })])).keys()]).not.toContain('roof-plan')
  })

  test('a room that loses the floor over it sees the slopes', () => {
    const project = roofed([pitched()], { headroom: unknown })
    const open = after(project, [{ do: 'remove', from: 'elements', id: 'attic-room' }, { do: 'remove', from: 'elements', id: 'attic-floor' }])
    expect([project, open].map((one) => projectRooms(one).get('ground-room')!.area)).toEqual([expect.closeTo(9.6 * 5.6, 6), null])
    expect(differences(project, open)).toContain('room:ground-room')
  })
})
