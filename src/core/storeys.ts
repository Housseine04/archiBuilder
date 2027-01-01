import type { Level, Project, Storey } from './types'
import { find, known } from './values'

/** From the lowest to the highest. */
export const storeysOf = (project: Project): Storey[] => Object.values(project.storeys).sort((a, b) => a.order - b.order)

/** The storey just above or below another one, by their order. */
export const neighbour = (project: Project, { order }: Storey, direction: 1 | -1): Storey | undefined =>
  direction === 1 ? storeysOf(project).find((one) => one.order > order) : storeysOf(project).findLast((one) => one.order < order)

/** Where a storey ends: at the floor of the next one, or at the first level above it that no storey stands on. */
export function levelAbove(project: Project, storey: Storey): Level | null {
  const next = neighbour(project, storey, 1)
  if (next) return find(project.levels, next.level) ?? null
  const taken = new Set(Object.values(project.storeys).map(({ level }) => level))
  const free = Object.values(project.levels).filter(({ id }) => !taken.has(id))
  const floor = known(find(project.levels, storey.level)?.elevation)
  const higher = free.flatMap((level) => {
    const at = known(level.elevation)
    return at !== undefined && floor !== undefined && at > floor ? [{ level, at }] : []
  }).sort((a, b) => a.at - b.at)
  return higher[0]?.level ?? (free.length === 1 && known(free[0]!.elevation) === undefined ? free[0]! : null)
}
