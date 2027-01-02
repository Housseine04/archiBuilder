import { describe, expect, test } from 'vitest'
import { upToRoof } from '../src/app/panels/to-roof'
import type { Project, Wall } from '../src/core/types'
import { analyse } from '../src/project'
import { done, given } from './core-sample'
import { pitched, roofed } from './roofed-house'

const WALLS = ['attic-0', 'attic-1', 'attic-2', 'attic-3']
const wallsOf = (project: Project) => WALLS.map((id) => project.elements[id] as Wall)
/** The attic with its four walls as high as the eaves. */
const low = (own: Record<string, unknown> = {}) => {
  const project = roofed([pitched(own)])
  return done(project, ['attic-1', 'attic-3'].map((id) => ({ do: 'set' as const, in: 'elements' as const, id, field: ['top', 'offset'], to: given(1) }))).project
}

describe('walls that go up to the roof', () => {
  test('the gables reach the ridge, and the walls under the eaves stay as they are', () => {
    const project = low()
    // Eaves at 4.00 m, and 3.00 m in at 45°: the ridge is at 7.00 m, 4.00 m over the level of the attic.
    expect(upToRoof(project, wallsOf(project))).toEqual(['attic-1', 'attic-3'].map((id) => ({ do: 'set', in: 'elements', id, field: ['top', 'offset'], to: given(4) })))
    const after = done(project, upToRoof(project, wallsOf(project))).project
    expect(upToRoof(after, wallsOf(after))).toEqual([])
  })

  const openUnder = (project: Project) => analyse(project).warnings.filter(({ id }) => id.startsWith('open-under:'))
  const steeper = (project: Project, slope: number) =>
    done(project, [0, 2].map((side) => ({ do: 'set' as const, in: 'elements' as const, id: 'roof', field: ['slopes', String(side)], to: given(slope) }))).project

  test('a gable that was never taken up is said, with how much stays open', () => {
    const project = low()
    // From the top of the gables at 4.00 m to the underside of the ridge, 0.20 × √2 m under 7.00 m.
    expect(openUnder(project)).toEqual([{
      id: 'open-under:roof', concerns: ['attic-1', 'attic-3', 'roof'],
      text: "Le mur « Mur attic 1 » et le mur « Mur attic 3 » s'arrêtent sous le toit « Toit » : il reste jusqu'à 2,72 m de vide au-dessus.",
    }])
    expect(openUnder(done(project, upToRoof(project, wallsOf(project))).project)).toEqual([])
    // Nothing is said of the house as it is drawn, with its gables under the ridge.
    expect(openUnder(roofed())).toEqual([])
  })

  test('a steeper roof leaves the gables open under its ridge: it is said until they are taken up again', () => {
    const closed = roofed()
    // At 60°, the ridge is at 4.00 + 3.00 × √3 = 9.196 m, and the roof is 0.40 m thick upright: the gables end at 7.00 m.
    const raised = steeper(closed, 60)
    expect(raised.elements['attic-1']).toBe(closed.elements['attic-1'])
    const [warning, ...others] = openUnder(raised)
    expect(others).toEqual([])
    expect(warning!.concerns).toEqual(['attic-1', 'attic-3', 'roof'])
    expect(warning!.text).toContain("il reste jusqu'à 1,80 m de vide au-dessus.")
    // The button of the warning is the one of the walls.
    const again = upToRoof(raised, warning!.concerns.map((id) => raised.elements[id]!))
    expect(again.map((command) => command.do === 'set' && [command.id, command.to])).toEqual([['attic-1', given(6.196)], ['attic-3', given(6.196)]])
    expect(openUnder(done(raised, again).project)).toEqual([])
  })

  test('nothing is said of inside walls, nor of a gable that stands out of a lower roof', () => {
    const inside = done(low(), ['attic-1', 'attic-3'].map((id) => ({ do: 'set' as const, in: 'elements' as const, id, field: ['external'], to: false }))).project
    expect(openUnder(inside)).toEqual([])
    // At 30° the ridge is at 5.73 m: the gables of 7.00 m pass through the roof, as a fire wall does.
    expect(openUnder(steeper(roofed(), 30))).toEqual([])
  })

  test('nothing is offered while the slope is not known, nor to the walls of the storey below', () => {
    const unknown = low({ slopes: { 0: { status: 'unknown' }, 2: { status: 'unknown' } } })
    expect(upToRoof(unknown, wallsOf(unknown))).toEqual([])
    const project = low()
    expect(upToRoof(project, [project.elements['ground-1']!])).toEqual([])
  })
})
