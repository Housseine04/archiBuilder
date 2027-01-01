import type { Id, Project } from '../core/types'
import { find } from '../core/values'
import { withoutRepeats, type Missing } from './missing'
import { roomShapes, type RoomShape } from './rooms'
import { joinedWalls, wallShapes, type WallShape } from './walls'

export { lengthOf as pathLength } from '../core/geometry'
export { flatten, pointAt } from '../core/path'
export { area, type Polygon } from './polygon'
export { assemblyThickness, wallShapes, type WallShape } from './walls'
export type { Missing } from './missing'
export { projectRooms, type RoomShape } from './rooms'

/** The shape of one wall, joined to the other walls of its storey. */
export function wallShape(project: Project, wallId: Id): WallShape {
  const wall = find(project.elements, wallId)
  if (wall?.type !== 'wall') return { ok: false, missing: [{ in: 'elements', id: wallId }] }
  return wallShapes(project, wall.storey).get(wallId)!
}

/** The walls and rooms of one storey, with every unknown value that keeps them from being complete. */
export function storeyPlan(
  project: Project,
  storeyId: Id,
): { walls: ReadonlyMap<Id, WallShape>; rooms: RoomShape[]; missing: Missing[] } {
  const walls = wallShapes(project, storeyId)
  const rooms = roomShapes(project, storeyId, joinedWalls(project, storeyId))
  const missing = withoutRepeats([...walls.values(), ...rooms].flatMap((shape) => shape.missing))
  return { walls, rooms, missing }
}
