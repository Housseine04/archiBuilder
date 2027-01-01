import { expect, test } from 'vitest'
import type { Project, SectionLine } from '../src/core/types'
import { planLines } from '../src/app/parts/plan-picture'
import { cutText, elevationName, isCutAway, newElevation, newSection, nextSectionName, pulled, setSection, turnElevation, turnSection } from '../src/app/panels/view-commands'
import { add, after, building, given, refusal } from './core-sample'

const AA: SectionLine = { id: 'A', name: 'AA', from: [0, 4], to: [10, 4] }
const withNorth = (degrees: number): Project => after(building(), [{ do: 'settings', field: ['north'], to: given(degrees) }])

test('the next section has the next pair of letters', () => {
  const project = building()
  // It already has AA and BB.
  expect(nextSectionName(project)).toBe('Coupe CC')
  expect(nextSectionName(after(project, [add('sections', { id: 'c', name: 'Coupe CC', from: [0, 0], to: [1, 0] })]))).toBe('Coupe DD')
  expect(nextSectionName(after(project, [{ do: 'remove', from: 'sections', id: 'A' }]))).toBe('Coupe AA')
})

test('a new section goes through the middle of the building and out on both sides', () => {
  const project = building()
  const plan = planLines(project, 'S0')!
  const along = after(project, [newSection(project, 'new', plan, false)]).sections['new']!
  // The plan is 10 m by 8 m, its walls 40 cm around their line.
  expect([along.from[1], along.to[1]]).toEqual([4, 4])
  expect(along.from[0]).toBeLessThan(-0.2)
  expect(along.to[0]).toBeGreaterThan(10.2)
  const across = after(project, [newSection(project, 'new', plan, true)]).sections['new']!
  expect([across.from[0], across.to[0]]).toEqual([5, 5])
  expect(across.from[1]).toBeLessThan(across.to[1])
})

test('the whole line is pulled without turning', () => {
  expect(pulled(AA, 'line', [5, 4], [5.5, 5.25])).toEqual({ ...AA, from: [0.5, 5.25], to: [10.5, 5.25] })
})

test('an end that is almost level becomes level, and one pulled further turns the section', () => {
  // 30 cm over 10 m is under two degrees.
  expect(pulled(AA, 'to', [10, 4], [10, 4.3]).to).toEqual([10, 4])
  expect(pulled(AA, 'to', [10, 4], [10, 6]).to).toEqual([10, 6])
  expect(pulled(AA, 'from', [0, 4], [9.9, 0]).from).toEqual([10, 0])
})

test('only the end that moved is sent, and a pull of nothing changes nothing', () => {
  expect(setSection(AA, pulled(AA, 'to', [10, 4], [10, 6]))).toHaveLength(1)
  expect(setSection(AA, pulled(AA, 'line', [3, 3], [3, 3]))).toEqual([])
  const project = building()
  // Both ends at the same place are not a section.
  expect(refusal(project, setSection(AA, { ...AA, to: [0, 4] }))).not.toBe('accepted')
})

test('a section seen from the other side is the same line travelled the other way', () => {
  const project = building()
  const next = after(project, turnSection(project.sections['A']!))
  expect(next.sections['A']).toEqual({ id: 'A', name: 'AA', from: [10, 4], to: [0, 4] })
})

test('a façade has the name of the side that it faces', () => {
  // North at the top of the plan: looking upwards, one sees the south façade.
  const project = after(withNorth(90), [{ do: 'remove', from: 'elevations', id: 'south' }])
  expect(elevationName(project, 90)).toBe('Façade sud')
  // With the north to the right of the plan, the bottom is the east.
  expect(elevationName(after(withNorth(0), [{ do: 'remove', from: 'elevations', id: 'east' }]), 90)).toBe('Façade est')
  expect(elevationName(project, 45)).toBe('Façade sud-ouest')
})

test('without a north, a façade is numbered and no side is invented', () => {
  expect(elevationName(building(), 90)).toBe('Façade 5')
})

test('a new façade takes a side that has none, then it is turned', () => {
  const project = after(building(), [{ do: 'remove', from: 'elevations', id: 'north' }])
  const next = after(project, [newElevation(project, 'new')])
  expect(next.elevations['new']!.towards).toBe(270)
  expect(after(next, turnElevation(next.elevations['new']!, -45)).elevations['new']!.towards).toBe(315)
})

test('a cut that leaves nothing of a storey ends when this storey is chosen, and says its height meanwhile', () => {
  const cut = { kind: 'horizontal', height: 5.25 } as const
  expect(cutText(cut)).toBe('Coupe à +5,25')
  // Storeys at 3,20 and 6,30: the cut goes through the first, and takes the second away.
  expect(isCutAway(cut, 3.2)).toBe(false)
  expect(isCutAway(cut, 6.3)).toBe(true)
  expect(isCutAway({ kind: 'vertical', angle: 90, offset: 0 }, 6.3)).toBe(false)
  expect(isCutAway(null, 6.3)).toBe(false)
})
