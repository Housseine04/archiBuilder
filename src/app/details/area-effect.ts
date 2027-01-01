import { apply } from '../../core/apply'
import type { Command, Id, Project, Room } from '../../core/types'
import { clean, find, heightOf } from '../../core/values'
import { projectRooms, type RoomShape } from '../../plan'
import { contains } from '../../plan/polygon'
import { polygonOf } from '../../plan/rings'

/** The area that a room would have after a choice, in square metres. Null when it is not known. */
export function areaAfter(project: Project, room: Id, commands: Command[]): number | null {
  const result = apply(project, commands, 'architect')
  return result.ok ? projectRooms(result.project).get(room)?.area ?? null : null
}

/** The floor that a room stands on, as far as the slabs of its storey say it. */
function floorOf(project: Project, { at, storey }: Room): number | undefined {
  const heights = Object.values(project.elements).flatMap((element) => {
    if (element.type !== 'slab' || element.storey !== storey) return []
    const floor = polygonOf(element.outline, element.holes)
    return floor && contains(floor, at) ? heightOf(project, element.top) ?? [] : []
  })
  return heights.length > 0 ? Math.max(...heights) : undefined
}

/** The largest step between the floor of a room and those of the rooms in the same place. */
export function stepIn(project: Project, { id, boundary }: RoomShape): number | undefined {
  const room = find(project.elements, id)
  if (room?.type !== 'room' || !boundary) return undefined
  const own = floorOf(project, room)
  const steps = Object.values(project.elements).flatMap((other) => {
    if (other.type !== 'room' || other.id === id || other.storey !== room.storey || !contains(boundary, other.at)) return []
    const floor = floorOf(project, other)
    return floor === undefined || own === undefined ? [] : [clean(Math.abs(floor - own))]
  })
  const most = Math.max(0, ...steps)
  return most > 0 ? most : undefined
}
