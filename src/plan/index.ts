import type { Id, Project } from '../core/types'
import { find, heightOf } from '../core/values'
import { withoutRepeats, type Missing } from './missing'
import { roomShapes, type RoomShape } from './rooms'
import { storeyWalls, wallShapes, type WallShape } from './walls'

export { lengthOf as pathLength } from '../core/geometry'
export { flatten, pointAt } from '../core/path'
export { area, type Polygon } from './polygon'
export { assemblyThickness, type WallShape } from './walls'
export type { Missing } from './missing'
export type { RoomShape } from './rooms'
export { projectRooms } from './under-roofs'

/**
 * The shape of one wall, joined to the other walls of its storey.
 * This works out the joints of the whole storey: use `storeyPlan` when several walls are needed.
 */
export function wallShape(project: Project, wallId: Id): WallShape {
  const wall = find(project.elements, wallId)
  if (wall?.type !== 'wall') return { ok: false, missing: [{ in: 'elements', id: wallId }] }
  return wallShapes(project, storeyWalls(project, wall.storey), wallId).get(wallId)!
}

/**
 * The walls and rooms of one storey, and the walls that pass through it, with every unknown value that keeps them from being complete.
 * The areas are those of whole rooms: `projectRooms` also leaves out what is too low under a sloped roof.
 */
export function storeyPlan(
  project: Project,
  storeyId: Id,
): { walls: Map<Id, WallShape>; rooms: RoomShape[]; missing: Missing[] } {
  const storey = storeyWalls(project, storeyId)
  const walls = new Map([...wallShapes(project, storey)].map(([id, shape]) => [id, seenFrom(project, storeyId, id, shape)]))
  const rooms = roomShapes(project, storeyId, storey, storey.walls.flatMap(({ id }) => {
    const shape = walls.get(id)
    return shape?.ok ? [shape.outline] : []
  }))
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
