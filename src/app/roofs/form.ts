import type { Param, Point, Roof, RoofSide } from '../../core/types'
import { sidesOf, type Side } from '../../edit/roofs'
import { dot, gap } from '../../edit/plane'
import { UNKNOWN, withSides } from './changes'

/** The forms that have a name. `mixed` is any other one: its sides were chosen one by one. */
export const FORMS = [
  { value: 'flat', name: 'Plat' }, { value: 'one', name: 'Un versant' }, { value: 'two', name: 'Deux versants' }, { value: 'hips', name: 'Croupes' },
  { value: 'half-hips', name: 'Demi-croupes' }, { value: 'mansard', name: 'Mansarde' }, { value: 'mixed', name: 'Mixte' },
] as const

export type FormName = (typeof FORMS)[number]['value']

/** What was given to the sides of a roof, also before it took its present form. It is taken again when a form needs it. */
export type Given = Pick<Roof, 'slopes' | 'sides'>

/** In metres. */
const ALIGNED = 1e-3

const around = ({ outline }: Roof): Side[] => sidesOf({ outline, holes: [] })
const isAlong = (side: Side, other: Side) => Math.abs(dot(side.inwards, other.along)) < ALIGNED

/** All the sides that run in one direction, when they look both ways: a ridge can stand between them. */
function arePair(some: readonly Side[], all: readonly Side[]): boolean {
  const [first] = some
  return first !== undefined && some.every((side) => isAlong(side, first)) && some.some((side) => dot(side.inwards, first.inwards) < 0)
    && all.every((side) => some.includes(side) || !isAlong(side, first))
}

/** The sides of the holes do not count: a form is that of the outline. */
export function formOf(roof: Roof): FormName {
  if (Object.keys(roof.slopes).length === 0) return 'flat'
  const all = around(roof)
  const sloped = all.filter(({ index }) => roof.slopes[index])
  const uppers = all.filter(({ index }) => roof.sides?.[index]?.upper)
  const gables = all.filter(({ index }) => roof.sides?.[index]?.gable)
  const isAll = sloped.length === all.length
  if (uppers.length > 0) return gables.length === 0 && uppers.length === sloped.length && (isAll || arePair(sloped, all)) ? 'mansard' : 'mixed'
  if (gables.length > 0) return isAll && arePair(all.filter((side) => !gables.includes(side)), all) ? 'half-hips' : 'mixed'
  if (isAll) return 'hips'
  return arePair(sloped, all) ? 'two' : sloped.length === 1 ? 'one' : 'mixed'
}

/** The longest of some sides, the first one of equals. */
const longest = (sides: readonly Side[]) => sides.reduce((best, side) => (gap(side.from, side.to) > gap(best.from, best.to) + ALIGNED ? side : best))

/** The value that stands in all of these places. Undefined when they differ or when there is none. */
function only<T>(values: ReadonlyArray<T | undefined>): T | undefined {
  const own = values.filter((value) => value !== undefined)
  return own.every((value) => JSON.stringify(value) === JSON.stringify(own[0])) ? own[0] : undefined
}

/**
 * The roof in another form. It keeps the slopes that it has, in the direction that they have. A side that needs a value takes the one that
 * was given to it before, or the one that all the others have. Without one, it is unknown.
 */
export function withForm(roof: Roof, form: Exclude<FormName, 'mixed'>, before: Given): Roof {
  if (form === 'flat') {
    const { sides: _sides, flatAbove: _flat, eaves: _eaves, ...rest } = roof
    return { ...rest, slopes: {} }
  }
  const all = around(roof)
  const now = all.filter(({ index }) => roof.slopes[index])
  const main = longest(now.length > 0 ? now : all)
  const along = all.filter((side) => isAlong(side, main))
  const sloped = form === 'one' ? [main] : form === 'two' || (form === 'mansard' && now.length < all.length) ? along : all

  const again = <T>(pick: (given: Given, side: number) => T | undefined, side: number): T | undefined =>
    pick(roof, side) ?? pick(before, side) ?? only(all.map(({ index }) => pick(roof, index))) ?? only(all.map(({ index }) => pick(before, index)))
  const slopes: Record<number, Param> = Object.fromEntries(Object.entries(roof.slopes).filter(([side]) => Number(side) >= all.length))
  const sides: Record<number, RoofSide> = Object.fromEntries(Object.entries(roof.sides ?? {}).filter(([side]) => Number(side) >= all.length))
  for (const side of all) {
    const { index } = side
    const overhang = now.length > 0 ? roof.sides?.[index]?.overhang : again((given, one) => given.sides?.[one]?.overhang, index)
    sides[index] = {
      ...(overhang && { overhang }),
      ...(form === 'half-hips' && !along.includes(side) && { gable: again((given, one) => given.sides?.[one]?.gable, index) ?? UNKNOWN }),
      ...(form === 'mansard' && sloped.includes(side) && { upper: again((given, one) => given.sides?.[one]?.upper, index) ?? { height: UNKNOWN, slope: UNKNOWN } }),
    }
    if (sloped.includes(side)) slopes[index] = again((given, one) => given.slopes[one], index) ?? UNKNOWN
  }
  return withSides({ ...roof, slopes }, sides)
}

/** What was given so far, with what the roof has now. */
export const remembered = (before: Given, { slopes, sides = {} }: Given): Given => ({
  slopes: { ...before.slopes, ...slopes },
  sides: { ...before.sides, ...Object.fromEntries(Object.entries(sides).map(([side, own]) => [side, { ...before.sides?.[Number(side)], ...own }])) },
})

/** Each slope goes to the next side, with its half hip and its second slope. An overhang stays where it is. */
export function turned(roof: Roof): Roof {
  const count = roof.outline.points.length
  const from = (side: number) => (side < count ? (side + count - 1) % count : side)
  const sides = Array.from({ length: count + roof.holes.reduce((sum, { points }) => sum + points.length, 0) }, (_, side) => side)
  const slopes = Object.fromEntries(sides.flatMap((side) => (roof.slopes[from(side)] ? [[side, roof.slopes[from(side)]!]] : [])))
  return withSides({ ...roof, slopes }, Object.fromEntries(sides.map((side) => {
    const { overhang } = roof.sides?.[side] ?? {}
    const { overhang: _stays, ...moving } = roof.sides?.[from(side)] ?? {}
    return [side, { ...(overhang && { overhang }), ...moving }]
  })))
}

/** The middle of a side and the way out of the roof, where its number stands. */
export const outwards = ({ from, to, inwards }: Side): { middle: Point; out: Point } =>
  ({ middle: [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], out: [-inwards[0], -inwards[1]] })
