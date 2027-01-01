import type { Element, ElementType, GlobalValue, Height, Id, Opening, Param, Project, Value } from '../../core/types'
import { levelAbove, storeysOf } from '../../core/storeys'
import { find, known } from '../../core/values'
import { unknownFrom } from '../../edit/heights'
import type { Choices } from '../../edit/types'

export const UNKNOWN: Value = { status: 'unknown' }
/** A new door has a leaf, which the architect can turn before or after it is placed. */
export const LEAF: NonNullable<Opening['leaf']> = { hinge: 'start', side: 'left' }

/** The storey that is drawn first: the ground floor, or the lowest one above it. */
export const firstStorey = (project: Project): Id | null => {
  const storeys = storeysOf(project)
  return (storeys.find(({ order }) => order >= 0) ?? storeys.at(-1))?.id ?? null
}

/** Levels from the highest to the lowest. Those without a height come last. */
export function levelsOf(project: Project) {
  const heightOf = (value: Value) => known(value) ?? -Infinity
  return Object.values(project.levels).sort((a, b) => heightOf(b.elevation) - heightOf(a.elevation))
}

export const isUnknown = (height: Height) => height.offset !== undefined && 'status' in height.offset && height.offset.status === 'unknown'

/**
 * The same choices on another storey: what stood on the floor stands on the new floor, and what reached the next storey
 * reaches the one above. What stood at a height of its own, such as half a level up, stands on the new floor too, unless this height
 * is there as well. An upper end that has no counterpart there is unknown again.
 */
export function onStorey(project: Project, { wall, slab, stair }: Choices, before: Id | null, after: Id | null): Partial<Choices> {
  const [old, other] = [find(project.storeys, before ?? ''), find(project.storeys, after ?? '')]
  if (!old || !other || old.level === other.level) return {}
  const [from, to] = [old.level, other.level]
  const [above, next] = [levelAbove(project, old)?.id, levelAbove(project, other)?.id]
  const at = (level: Id | undefined) => known(find(project.levels, level ?? '')?.elevation ?? UNKNOWN)
  const [floor, ceiling] = [at(to), at(next)]
  const isOver = (level: Id) => (at(level) ?? Infinity) > (floor ?? -Infinity)
  const isHere = (level: Id) => level !== from && level !== above && isOver(level) && (at(level) ?? -Infinity) < (ceiling ?? Infinity)
  const standing = (height: Height): Height => (height.level === from ? { ...height, level: to } : isHere(height.level) ? height : { level: to })
  const reaching = (height: Height): Height => {
    if (height.level === from) return { ...height, level: to }
    if (height.level !== above) return isOver(height.level) ? height : unknownFrom(to)
    return next === undefined ? unknownFrom(to) : { ...height, level: next }
  }
  return {
    ...(wall && { wall: { ...wall, base: standing(wall.base), top: reaching(wall.top) } }),
    ...(slab && { slab: { ...slab, level: isHere(slab.level) ? slab.level : to } }),
    ...(stair && { stair: { ...stair, from: standing(stair.from), to: reaching(stair.to) } }),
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
