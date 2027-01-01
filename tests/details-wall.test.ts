import { describe, expect, test } from 'vitest'
import { addHole, holeProblem, netArea, rectangleIn, removeHole } from '../src/app/details/holes'
import { addCap, addUpper, withoutPart } from '../src/app/details/wall-commands'
import { frontOf } from '../src/app/details/wall-section'
import { wallTop } from '../src/app/details/wall-top'
import type { Footing, Project, Wall } from '../src/core'
import { questions } from '../src/core'
import { add, after, given, refusal, set, unknown } from './core-sample'
import { at, box, house, path, shell, wall } from './levels-house'

const layer = (name: string, role: string, thickness: number) => ({ name, role, thickness: given(thickness) })
/** The house with walls of 0,40 m, from the inside to the outside, and a composition of 0,18 m for what is thinner. */
const masonry = (own: Record<string, unknown> = {}) => house(
  add('assemblies', { id: 'facade', name: 'Façade', layers: [layer('Bloc', 'structure', 0.14), layer('Isolant', 'insulation', 0.14), layer('Lame', 'cavity', 0.03), layer('Parement', 'finish', 0.09)] }),
  add('assemblies', { id: 'upstand', name: 'Acrotère', layers: [layer('Béton', 'structure', 0.12), layer('Isolant', 'insulation', 0.06)] }),
  ...shell('wall', [0, 12], { assembly: 'facade' }),
  ...Object.entries(own).map(([field, to]) => set('wall-south', [field], to)),
)
const southOf = (project: Project) => project.elements['wall-south'] as Wall
const topOf = (project: Project) => wallTop(project, southOf(project))
const asked = (project: Project, id: string) => questions(project).filter(({ concerns }) => concerns.some((one) => one.id === id)).length

describe('the top of a wall in section', () => {
  test('shows the layers from the street to the inside', () => {
    const { lower, thickness, cap, upper } = topOf(masonry())
    expect(lower.bands.map(({ role, to }) => [role, to])).toEqual([['finish', 0.09], ['cavity', 0.12], ['insulation', 0.26], ['structure', 0.4]])
    expect([thickness, cap, upper]).toEqual([0.4, null, null])
  })

  test('the thinner part of a parapet stands on the face that it is flush with, under its cap', () => {
    const project = masonry({
      upper: { from: at('high', -0.45), assembly: 'upstand', flush: 'right' }, cap: { thickness: given(0.06), left: given(0.03), right: given(0.05) },
    })
    const { upper, upperHeight, cap } = topOf(project)
    expect(upperHeight).toBe(0.45)
    // Outdoors is on the right of this wall: 0.06 of insulation, then 0.12 of concrete, from the outer face.
    expect(upper!.bands.map(({ role, from, to }) => [role, from, to])).toEqual([['insulation', 0, 0.06], ['structure', 0.06, 0.18]])
    // 0.05 past the outer face, and 0.18 + 0.03 inwards.
    expect([cap!.left, cap!.right, cap!.low]).toEqual([-0.05, 0.21, -0.06])
  })

  test('a part in the middle has the same on both sides', () => {
    const { upper } = topOf(masonry({ upper: { from: at('high', -0.45), assembly: 'upstand', flush: 'centre' } }))
    // (0.40 − 0.18) / 2 = 0.11
    expect([upper!.bands[0]!.from, upper!.bands.at(-1)!.to]).toEqual([0.11, 0.29])
  })

  test('a tall part is cut short, and keeps its figure', () => {
    const { upper, upperHeight } = topOf(masonry({ upper: { from: at('zero', 0.5), assembly: 'upstand', flush: 'right' } }))
    // 2.90 − 0.50
    expect(upperHeight).toBe(2.4)
    expect(upper!.isShortened).toBe(true)
  })

  test('outdoors is the front of a wall of the façade, and its right that of a partition', () => {
    const project = after(masonry(), [wall('inside', [5, 0], [5, 6], { assembly: 'thin', external: false })])
    expect(frontOf(project, southOf(project))).toBe('right')
    expect(frontOf(project, project.elements['inside'] as Wall)).toBe('right')
    const turned = house(wall('wall-south', [12, 0], [0, 0], { line: 'right' }), ...shell('wall').slice(1))
    expect(frontOf(turned, southOf(turned))).toBe('left')
  })
})

describe('what is added to a wall is asked for', () => {
  test('a cap has three figures to give, and its picture waits for them', () => {
    const project = after(masonry(), addCap([southOf(masonry())]))
    expect(southOf(project).cap).toEqual({ thickness: unknown, left: unknown, right: unknown })
    expect(asked(project, 'wall-south')).toBe(3)
    expect(topOf(project)).toMatchObject({ cap: { isOpen: true }, over: { front: undefined, back: undefined } })
    expect(southOf(after(project, withoutPart([southOf(project)], 'cap')))).toEqual(southOf(masonry()))
  })

  test('another top asks where it starts, from the level of the top of the wall', () => {
    const project = after(masonry(), addUpper([southOf(masonry())], 'upstand', () => 'right'))
    expect(southOf(project).upper).toEqual({ from: { level: 'high', offset: unknown }, assembly: 'upstand', flush: 'right' })
    expect(asked(project, 'wall-south')).toBe(1)
    expect(topOf(project)).toMatchObject({ upperHeight: undefined, upper: { isOpen: true } })
  })

  test('a cap of no thickness is refused', () => {
    expect(refusal(masonry({ cap: { thickness: unknown, left: unknown, right: unknown } }), [set('wall-south', ['cap', 'thickness'], given(0))])).toContain('supérieure à zéro')
  })
})

describe('the holes of a footing', () => {
  const raft = (own: Record<string, unknown> = {}) => house(add('elements', { id: 'raft', type: 'footing', storey: 'rdc', outline: box(1, 1, 10, 6), top: at('zero', -0.4), depth: given(0.3), ...own }))
  const footingOf = (project: Project) => project.elements['raft'] as Footing

  test('a rectangle is placed from the left and from the bottom of the outline', () => {
    const project = raft()
    const hole = rectangleIn(footingOf(project).outline, { left: 1, low: 0.5, width: 2, depth: 1.5 })
    // The outline starts at (1 ; 1): the hole goes from (2 ; 1.50) to (4 ; 3).
    expect(hole.points).toEqual([[2, 1.5], [4, 1.5], [4, 3], [2, 3]])
    const pierced = after(project, addHole(footingOf(project), hole))
    // 9 × 5 = 45 m², less 2 × 1.5 = 3 m².
    expect([netArea(footingOf(project)), netArea(footingOf(pierced))]).toEqual([45, 42])
    expect(footingOf(after(pierced, removeHole(footingOf(pierced), 0)))).toEqual(footingOf(project))
  })

  test('one that passes the outline is refused before it is made', () => {
    const footing = footingOf(raft())
    expect(holeProblem(footing, { left: 1, low: 0.5, width: 2, depth: 1.5 })).toBeNull()
    // 8 + 1.5 = 9.50, and the outline is 9 m wide.
    expect(holeProblem(footing, { left: 8, low: 0.5, width: 1.5, depth: 1 })).toBe("Le vide doit rester à l'intérieur du contour.")
    expect(holeProblem(footing, { left: 1, low: 1, width: 0, depth: 1 })).toContain('supérieures à zéro')
  })

  test('the missing corner of an outline is no place for a hole', () => {
    // 6 m by 4 m without its upper right quarter, from (3 ; 2).
    const footing = footingOf(raft({ outline: path([0, 0], [6, 0], [6, 2], [3, 2], [3, 4], [0, 4]) }))
    expect(holeProblem(footing, { left: 4, low: 2.5, width: 1, depth: 1 })).toContain('du contour')
    // The first one stops 0.10 m before the corner at (3 ; 2), and the second one passes it.
    expect(holeProblem(footing, { left: 2, low: 1, width: 0.9, depth: 2 })).toBeNull()
    expect(holeProblem(footing, { left: 2, low: 1, width: 2, depth: 2 })).toContain('du contour')
  })

  test('two holes do not touch each other', () => {
    const footing = footingOf(raft({ holes: [box(3, 2, 4, 3)] }))
    // The first one is 2 m from the left and 1 m from the bottom, 1 m wide and deep.
    expect(holeProblem(footing, { left: 2.5, low: 1.5, width: 2, depth: 1 })).toBe('Ce vide en touche un autre.')
    expect(holeProblem(footing, { left: 1, low: 0.5, width: 4, depth: 3 })).toBe('Ce vide en touche un autre.')
    expect(holeProblem(footing, { left: 3.5, low: 1, width: 1, depth: 1 })).toBeNull()
  })

  test('an outline that was seen in part stays a question', () => {
    expect(asked(raft({ extent: 'unknown' }), 'raft')).toBe(1)
    expect(asked(raft(), 'raft')).toBe(0)
  })
})
