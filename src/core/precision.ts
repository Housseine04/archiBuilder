import { holderOf } from './ends'
import { WRITTEN_GAP } from './figures'
import type { Bound, Height, Param, Project, Seen, Value } from './types'
import { find } from './values'

/** The values that place these ends and that were measured on a sheet, not written. */
export const measuredIn = (project: Project, bounds: readonly Bound[]): Array<Value | Seen> =>
  bounds.flatMap((bound) => behind(project, bound)).filter((value): value is Value | Seen =>
    value !== undefined && value.status !== 'unknown' && value.origin.kind === 'measured')

/** How far the model can be from a written figure. What was measured on a sheet is only as exact as the sheet. */
export function limitFor(project: Project, bounds: readonly Bound[], figure: number): number {
  const { length, ratio } = project.settings.tolerance
  return measuredIn(project, bounds).length > 0 ? Math.max(length, ratio * figure) : WRITTEN_GAP
}

function behind(project: Project, bound: Bound): Array<Value | Seen | undefined> {
  const param = (one: Param | undefined) => (one && 'global' in one ? find(project.globals, one.global)?.value : one)
  const height = (one: Height) => [find(project.levels, one.level)?.elevation, param(one.offset)]
  if (bound.kind === 'level') return height({ level: bound.level })
  const element = find(project.elements, holderOf(bound))
  if (!element) return []
  if (bound.kind === 'wall') return [element.seen]
  if (bound.kind === 'point') return [element.seen, ...('path' in element ? element.path.sources ?? [] : 'outline' in element ? element.outline.sources ?? [] : []).map(({ seen }) => seen)]
  if (element.type === 'opening') {
    const { edge } = bound as Extract<Bound, { kind: 'opening' }>
    if (edge === 'start' || edge === 'end') return [param(element.position), ...(edge === 'end' ? [param(element.width)] : [])]
    const sill = element.sillAt ? height(element.sillAt) : [param(element.sill)]
    return edge === 'sill' ? sill : element.headAt ? height(element.headAt) : [...sill, param(element.height)]
  }
  const low = 'base' in element ? element.base : 'from' in element ? element.from : undefined
  const high = 'top' in element ? element.top : 'to' in element ? element.to : undefined
  return [...height((bound.kind === 'bottom' ? low ?? high : high ?? low)!)]
}
