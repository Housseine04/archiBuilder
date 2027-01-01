import type { Height, Id, Lift, Project, Storey } from './types'
import { heightOf } from './values'

/** An end of the shaft of a lift. */
export interface ShaftEnd {
  height: number
  /** The last level that is known on the way to the end, while the end itself is not. */
  level?: Id
}

/** How far a lift is known to go. An end is absent when no level on its way is known. */
export function shaftOf(project: Project, { storey, base, top }: Lift): { low?: ShaftEnd; high?: ShaftEnd } {
  const storeys = Object.values(project.storeys).sort((a, b) => a.order - b.order)
  const endOf = (end: Height, onTheWay: readonly Storey[]): ShaftEnd | undefined => {
    const height = heightOf(project, end)
    if (height !== undefined) return { height }
    for (const level of [end.level, ...onTheWay.map((one) => one.level)]) {
      const known = heightOf(project, { level })
      if (known !== undefined) return { height: known, level }
    }
    return undefined
  }
  const of = (level: Id) => storeys.find((one) => one.level === level)
  // A level without a storey is over the last one when a lift ends there, and under its own storey when a lift starts there.
  const [first, last] = [of(base.level)?.order, of(top.level)?.order ?? Infinity]
  const own = project.storeys[storey]!.order
  const [low, high] = [
    endOf(base, storeys.filter(({ order }) => (first === undefined ? order >= own : order > first))),
    endOf(top, storeys.filter(({ order }) => order < last).reverse()),
  ]
  return { ...(low && { low }), ...(high && { high }) }
}
