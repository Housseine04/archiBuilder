import type { Needed } from '../core/needed'
import type { Id, Project } from '../core/types'
import { heightOf } from '../core/values'
import type { RoomShape } from './rooms'

/** Under level 0,00 by this much, in metres, a floor is under the ground of a flat plot. */
const SUNK = 0.03

/** What the rooms and the floors need from the settings, and that the architect has not chosen. */
export function neededBy(project: Project, rooms: ReadonlyMap<Id, RoomShape>): Needed {
  const measured = [...rooms.values()]
  const { ground, groundLevel, around } = project.settings
  const isLandKnown = groundLevel !== undefined || (ground !== undefined && (ground.marks.length > 0 || around !== undefined))
  const lists = {
    headroom: measured.filter(({ under }) => under?.needsHeadroom),
    roomStep: measured.filter(({ undecided }) => undecided?.includes('roomStep')),
    stairsInRooms: measured.filter(({ undecided }) => undecided?.includes('stairsInRooms')),
    groundLevel: isLandKnown ? [] : Object.values(project.elements).filter((element) => element.type === 'slab' && (heightOf(project, element.top) ?? 0) < -SUNK),
  }
  return Object.fromEntries(Object.entries(lists).flatMap(([setting, found]) => (found.length === 0 ? [] : [[setting, found.map(({ id }) => id)]])))
}
