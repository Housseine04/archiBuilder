import type { Id, Project } from '../core/types'
import { find, heightOf } from '../core/values'
import { withoutRepeats, type Missing } from './missing'
import { roomShapes, type RoomShape } from './rooms'
import { joinedWalls, wallShapes, type WallShape } from './walls'

export { lengthOf as pathLength } from '../core/geometry'
export { flatten, pointAt } from '../core/path'
export { area, type Polygon } from './polygon'
export { assemblyThickness, wallShapes, type WallShape } from './walls'
export type { Missing } from './missing'
export type { RoomShape } from './rooms'
export { projectRooms } from './under-roofs'

/** The shape of one wall, joined to the other walls of its storey. */
export function wallShape(project: Project, wallId: Id): WallShape {
  const wall = find(project.elements, wallId)
  if (wall?.type !== 'wall') return { ok: false, missing: [{ in: 'elements', id: wallId }] }
  return wallShapes(project, wall.storey).get(wallId)!
}

/** The walls of one storey, and those that pass through it. */
export const planWalls = (project: Project, storeyId: Id): ReadonlyMap<Id, WallShape> =>
  new Map([...wallShapes(project, storeyId)].map(([id, shape]) => [id, seenFrom(project, storeyId, id, shape)]))

/**
 * The same walls and the rooms between them, with every unknown value that keeps them from being complete.
 * The areas are those of whole rooms: `projectRooms` also leaves out what is too low under a sloped roof.
 */
export function storeyPlan(
  project: Project,
  storeyId: Id,
): { walls: ReadonlyMap<Id, WallShape>; rooms: RoomShape[]; missing: Missing[] } {
  const walls = planWalls(project, storeyId)
  const rooms = roomShapes(project, storeyId, joinedWalls(project, storeyId))
  const missing = withoutRepeats([...walls.values(), ...rooms].flatMap((shape) => shape.missing))
  return { walls, rooms, missing }
}

/** A wall of another storey, with what it has above the floor of this one. What is missing in the rest is told on its own storey. */
function seenFrom(project: Project, storeyId: Id, wallId: Id, shape: WallShape): WallShape {
  const wall = find(project.elements, wallId)
  if (!shape.ok || wall?.type !== 'wall' || wall.storey === storeyId) return shape
  const floor = heightOf(project, { level: find(project.storeys, storeyId)!.level })! - heightOf(project, wall.base)!
  const isSeen = ({ head }: { head: number }) => head > floor + 1e-6
  return {
    ...shape, openings: shape.openings.filter(isSeen), incomplete: [], missing: [],
    ...(shape.upper && { upper: { ...shape.upper, openings: shape.upper.openings.filter(isSeen) } }),
  }
}
