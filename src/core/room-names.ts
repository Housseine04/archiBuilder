import { elementName, quoted } from './french'
import type { Project, Room } from './types'
import { byId, find } from './values'
import { gap } from './vectors'

/** "la pièce « WC » près de « Chambre 1 »": a room, told apart from those that have the same name. */
export function roomName(project: Project, room: Room): string {
  const isElsewhere = twinsOf(project, room).some(({ storey }) => storey !== room.storey)
  const storey = isElsewhere ? find(project.storeys, room.storey) : undefined
  return `${elementName(project, room)}${besideOf(project, room)}${storey ? ` de l'étage ${quoted(storey.name)}` : ''}`
}

/** What tells a room from those of its storey that have the same name: a room that is nearer to it than to them, or else its number. */
export function besideOf(project: Project, room: Room): string {
  const twins = twinsOf(project, room).filter(({ storey }) => storey === room.storey)
  if (twins.length === 0) return ''
  const rooms = roomsOf(project).filter(({ storey }) => storey === room.storey)
  const [near] = rooms
    .filter(({ name }) => name && name !== room.name && rooms.filter((other) => other.name === name).length === 1)
    .filter(({ at }) => twins.every((twin) => gap(twin.at, at) > gap(room.at, at) + 1e-6))
    .sort((a, b) => gap(a.at, room.at) - gap(b.at, room.at) || byId(a, b))
  const all = [room, ...twins].sort(byId)
  return near ? ` près de ${quoted(near.name!)}` : ` (${all.indexOf(room) + 1} sur ${all.length})`
}

const roomsOf = (project: Project) => Object.values(project.elements).filter((element): element is Room => element.type === 'room')

const twinsOf = (project: Project, { id, name }: Room) => (name ? roomsOf(project).filter((other) => other.id !== id && other.name === name) : [])
