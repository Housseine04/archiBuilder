import { describe, expect, test } from 'vitest'
import { upToRoof } from '../src/app/panels/to-roof'
import type { Project, Wall } from '../src/core/types'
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

  test('nothing is offered while the slope is not known, nor to the walls of the storey below', () => {
    const unknown = low({ slopes: { 0: { status: 'unknown' }, 2: { status: 'unknown' } } })
    expect(upToRoof(unknown, wallsOf(unknown))).toEqual([])
    const project = low()
    expect(upToRoof(project, [project.elements['ground-1']!])).toEqual([])
  })
})
