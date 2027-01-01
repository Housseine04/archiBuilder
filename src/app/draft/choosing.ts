import type { Element, GlobalValue, Height, Id, Param, Project, Storey, Value } from '../../core/types'
import { find, known } from '../../core/values'
import type { Choices } from '../../edit/types'

export const UNKNOWN: Value = { status: 'unknown' }

/** The storeys, from the highest to the lowest. */
export const storeysOf = (project: Project): Storey[] => Object.values(project.storeys).sort((a, b) => b.order - a.order)

/** The storey that is drawn first: the ground floor, or the lowest one above it. */
export const firstStorey = (project: Project): Id | null => {
  const storeys = storeysOf(project)
  return (storeys.findLast(({ order }) => order >= 0) ?? storeys[0])?.id ?? null
}

/** Levels from the highest to the lowest. Those without a height come last. */
export function levelsOf(project: Project) {
  const heightOf = (value: Value) => known(value) ?? -Infinity
  return Object.values(project.levels).sort((a, b) => heightOf(b.elevation) - heightOf(a.elevation))
}

/** The next level above another one: that of the next storey, or the lowest one that is known to be higher. */
export function levelAbove(project: Project, level: Id): Id | null {
  const storeys = storeysOf(project)
  const next = storeys[storeys.findIndex((storey) => storey.level === level) - 1]
  if (next) return next.level
  const from = known(find(project.levels, level)?.elevation)
  if (from === undefined) return null
  return levelsOf(project).findLast(({ elevation }) => (known(elevation) ?? -Infinity) > from)?.id ?? null
}

export const isUnknown = (height: Height) => height.offset !== undefined && 'status' in height.offset && height.offset.status === 'unknown'

/** A height that the architect has not given yet. */
export const unknownFrom = (level: Id): Height => ({ level, offset: UNKNOWN })

/**
 * The same choices on another storey: what stood on the floor stands on the new floor, and what reached the next storey
 * reaches the one above. A height that has no counterpart there is unknown again.
 */
export function onStorey(project: Project, { wall, slab, stair }: Choices, before: Id | null, after: Id | null): Partial<Choices> {
  const [from, to] = [find(project.storeys, before ?? '')?.level, find(project.storeys, after ?? '')?.level]
  if (from === undefined || to === undefined || from === to) return {}
  const [above, next] = [levelAbove(project, from), levelAbove(project, to)]
  const moved = (height: Height): Height => {
    if (height.level === from) return { ...height, level: to }
    if (height.level !== above) return height
    return next === null ? unknownFrom(to) : { ...height, level: next }
  }
  return {
    ...(wall && { wall: { ...wall, base: moved(wall.base), top: moved(wall.top) } }),
    ...(slab && { slab: { ...slab, level: slab.level === from ? to : slab.level } }),
    ...(stair && { stair: { ...stair, from: moved(stair.from), to: moved(stair.to) } }),
  }
}

/** The shared values that can stand at a place: those that similar elements follow there, or those that have its name. */
export function sharedFor(project: Project, label: string, unit: GlobalValue['unit'], paramOf: (element: Element) => Param | undefined): GlobalValue[] {
  const counts = new Map<Id, number>()
  for (const element of Object.values(project.elements)) {
    const param = paramOf(element)
    if (param && 'global' in param) counts.set(param.global, (counts.get(param.global) ?? 0) + 1)
  }
  const usual = [...counts].sort((a, b) => b[1] - a[1]).flatMap(([id]) => find(project.globals, id) ?? [])
  if (usual.length > 0) return usual
  return Object.values(project.globals).filter((global) => global.unit === unit && global.name.toLowerCase().includes(label.toLowerCase()))
}
