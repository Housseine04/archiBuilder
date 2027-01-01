import { describe, expect, test } from 'vitest'
import { nearestStairs } from '../src/app/details/railing'
import { stairProfile } from '../src/app/details/stair-profile'
import type { Project, Railing, Stair } from '../src/core'
import { given, unknown } from './core-sample'
import { at, house, path, railing, stair } from './levels-house'

/** Straight, 5,20 m along its centre line, with 16 risers from 0,00 to +2,90. */
const withStair = (own?: Record<string, unknown>) => house(stair('stair', path([1, 1], [6.2, 1]), own))
const profileOf = (project: Project) => stairProfile(project, project.elements['stair'] as Stair)
const rounded = (value: number) => Math.round(value * 1e4) / 1e4

describe('a stair unrolled, as its small picture draws it', () => {
  test('a landing cuts a straight flight in two', () => {
    const { length, rise, flights, going, landings, steps } = profileOf(withStair({ landings: [{ at: given(2.1), length: given(1) }] }))
    expect([length, rise]).toEqual([5.2, 2.9])
    // 2.10 before the landing and 5.20 − 2.10 − 1.00 = 2.10 after it: 8 risers each.
    expect(flights.map(({ from, to, risers }) => [rounded(from), rounded(to), risers])).toEqual([[0, 2.1, 8], [3.1, 5.2, 8]])
    // 8 risers have 7 steps between them: 2.10 / 7.
    expect(rounded(going!)).toBe(0.3)
    // The landing is halfway: 8 × 2.90 / 16.
    expect(rounded(flights[0]!.high)).toBe(1.45)
    expect(landings).toEqual([{ from: 2.1, to: 3.1, isPlaceOpen: false, isLengthOpen: false }])
    expect(steps!.at(-1)!.map(rounded)).toEqual([5.2, 2.9])
  })

  test('a landing without figures has a place in the picture, and no steps are made up', () => {
    const { landings, steps, flights, going } = profileOf(withStair({ landings: [{ at: unknown, length: unknown }] }))
    expect(landings).toMatchObject([{ isPlaceOpen: true, isLengthOpen: true }])
    expect(landings[0]!.from).toBeGreaterThan(0)
    expect(landings[0]!.to).toBeLessThan(5.2)
    expect([steps, flights, going]).toEqual([null, [], null])
  })

  test('the height that it climbs waits for its level', () => {
    expect(profileOf(withStair({ to: at('high') }))).toMatchObject({ rise: 2.9, isRiseOpen: false })
    expect(profileOf(withStair({ to: { level: 'high', offset: unknown } })).isRiseOpen).toBe(true)
  })

  test('says in the words of the core why the steps cannot be made', () => {
    // A landing that starts at 5 m and is 1 m long goes past the end, at 5.20.
    const { reason, steps } = profileOf(withStair({ landings: [{ at: given(5), length: given(1) }] }))
    expect(steps).toBeNull()
    expect(reason).toMatch(/palier/)
  })
})

test('a railing is offered the stairs of its storey first, the nearest before the others', () => {
  const project = house(
    stair('far', path([1, 5], [6, 5])), stair('near', path([1, 1], [6, 1])), stair('above', path([1, 1.4], [6, 1.4]), { storey: 'et' }),
    railing('rail', path([1, 1.5], [6, 1.5])),
  )
  expect(nearestStairs(project, project.elements['rail'] as Railing).map(({ id }) => id)).toEqual(['near', 'far', 'above'])
})
