import { replacedAt } from '../core/replaced'
import { contentsOf } from '../core/shape'
import type { Element, Height, Id, Param, Project, Storey, Value } from '../core/types'
import { find, heightOf, resolve } from '../core/values'

/** The height of something above a level. Known even when the level itself is not, if both are measured from it. */
export function heightAbove(project: Project, height: Height, level: Id): number | undefined {
  if (height.level === level) return height.offset === undefined ? 0 : resolve(project, height.offset)
  const [high, low] = [heightOf(project, height), heightOf(project, { level })]
  return high === undefined || low === undefined ? undefined : high - low
}

/** Whether an element, or a value that shapes it, still waits for the architect: proposed by Claude, or changed by it. */
export const isProposed = (project: Project, element: Element): boolean =>
  element.seen?.status === 'proposed' || replacedAt(project, 'elements', element.id) !== undefined || hasValue(project, element, 'proposed')

/** Whether an element cannot be drawn because a value is missing: its own, that of the wall of an opening, or the level of its floor. */
export function isMissing(project: Project, element: Element): boolean {
  if (hasValue(project, element, 'unknown')) return true
  if (element.type === 'item') return heightOf(project, { level: find(project.storeys, element.storey)?.level ?? '' }) === undefined
  const wall = element.type === 'opening' ? find(project.elements, element.wall) : undefined
  return wall !== undefined && hasValue(project, wall, 'unknown')
}

function hasValue(project: Project, element: Element, status: Value['status']): boolean {
  const { refs, values } = contentsOf('elements', element)
  const has = (param: Param) => ('global' in param ? find(project.globals, param.global)?.value : param)?.status === status
  return values.some(({ param }) => has(param)) || refs.some((ref) =>
    ref.in === 'levels' ? find(project.levels, ref.id)?.elevation.status === status
      : ref.in === 'assemblies' && (find(project.assemblies, ref.id)?.layers ?? []).some(({ thickness }) => has(thickness)))
}

/** The storey just above or below another one, by their order. */
export function neighbour(project: Project, storey: Storey, direction: 1 | -1): Storey | undefined {
  return Object.values(project.storeys)
    .filter(({ order }) => (order - storey.order) * direction > 0)
    .sort((a, b) => (a.order - b.order) * direction)[0]
}
