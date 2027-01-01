import type { Command, Field, Param, Project, Roof, RoofOpening, RoofSide } from '../../core/types'
import { resolve } from '../../core/values'

/** What this panel changes of a roof. */
const FIELDS = ['assembly', 'slopes', 'sides', 'flatAbove', 'eaves', 'edge', 'openings'] as const

export const UNKNOWN: Param = { status: 'unknown' }

const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** The commands that turn a roof into another one. A field that the other one does not have goes away. */
export const changesOf = (before: Roof, after: Roof): Command[] => FIELDS.flatMap((field): Command[] =>
  (isSame(before[field], after[field]) ? [] : [{ do: 'set', in: 'elements', id: before.id, field: [field], to: after[field] ?? null }]))

/** The roof with something else at one place. What is around it is made when it is not there, and goes away once it is empty. */
export function withAt(roof: Roof, field: Field, to: unknown): Roof {
  const next = placed(roof, field, to) as Roof
  return field[0] === 'sides' ? withSides(next, next.sides ?? {}) : next
}

/** Undefined takes the field away. */
function placed(target: unknown, [key, ...rest]: Field, to: unknown): unknown {
  if (key === undefined) return to
  if (Array.isArray(target)) return target.map((one, i) => (i === key ? placed(one, rest, to) : one))
  const inside = (target ?? {}) as Record<string | number, unknown>
  const next = placed(inside[key], rest, to)
  if (next !== undefined) return { ...inside, [key]: next }
  const { [key]: _gone, ...others } = inside
  return others
}

/** Sides that have nothing of their own are not kept. */
export function withSides({ sides: _before, ...roof }: Roof, sides: Record<number, RoofSide>): Roof {
  const own = Object.entries(sides).filter(([, side]) => Object.keys(side).length > 0)
  return own.length === 0 ? roof : { ...roof, sides: Object.fromEntries(own) }
}

export function withOpenings({ openings: _before, ...roof }: Roof, openings: RoofOpening[]): Roof {
  return openings.length === 0 ? roof : { ...roof, openings }
}

/** What several values have in common, such as the slope of all the sides. */
export type Shared =
  | { is: 'number'; value: number }
  /** None of them is given: the edge has no overhang. */
  | { is: 'absent' }
  | { is: 'unknown' }
  | { is: 'mixed' }

export function sharedBy(project: Project, params: ReadonlyArray<Param | undefined>): Shared {
  const all = params.map((param): Shared => {
    const value = param && resolve(project, param)
    return !param ? { is: 'absent' } : value === undefined ? { is: 'unknown' } : { is: 'number', value }
  })
  return all[0] && all.every((one) => isSame(one, all[0])) ? all[0] : { is: 'mixed' }
}
