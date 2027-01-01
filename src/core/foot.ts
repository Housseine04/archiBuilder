import type { Opening, Project } from './types'
import { differ, find, heightOf } from './values'

/** Whether the wall of an opening stands on the level of its storey: what is measured from the foot of the wall is then measured from the floor. */
export function standsOnLevel(project: Project, { wall, storey }: Opening): boolean {
  const holder = find(project.elements, wall)
  const level = find(project.storeys, storey)?.level
  if (holder?.type !== 'wall' || level === undefined) return true
  const [foot, floor] = [heightOf(project, holder.base), heightOf(project, { level })]
  return foot === undefined || floor === undefined ? holder.base.level === level && !holder.base.offset : !differ(foot, floor, 0.005)
}
