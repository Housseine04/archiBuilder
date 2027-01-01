import type { Command, Id, Project, Room } from '../../core/types'
import { find } from '../../core/values'
import { cleaned } from '../plane'
import type { Furnish } from '../types'
import { arrange, type Layout } from './layout'
import { PASSAGE } from './measures'
import { callingOf, type Purpose } from './names'
import { RECIPES, type Order } from './recipes'
import { spaceOf } from './space'

/** In square metres: a living room of this size also takes the table, when no other room does. */
const WITH_TABLE = 20

/** Furnishes a room as its name says. What stands there already stays, and is not given twice. */
export const furnish: Furnish = (project, id) => {
  const room = find(project.elements, id)
  if (room?.type !== 'room' || room.use === 'void') return null
  const calling = callingOf(room)
  const space = calling.purposes.length > 0 ? spaceOf(project, room) : null
  if (!space) return null
  const others = Object.values(project.elements).filter((other): other is Room => other.type === 'room' && other.use !== 'void' && other.id !== id)
  const eatsHere = calling.purposes.includes('living') && space.area >= WITH_TABLE && others.every((other) => !callingOf(other).purposes.includes('dining'))
  const purposes: readonly Purpose[] = eatsHere ? [...new Set<Purpose>([...calling.purposes, 'dining'])] : calling.purposes
  const order: Order = {
    area: space.area, calling: { ...calling, purposes },
    hasToiletNear: others.some((other) => other.storey === room.storey && callingOf(other).purposes.includes('toilet')),
  }
  const isPassage = purposes.every((purpose) => purpose === 'entrance' || purpose === 'landing')
  const layout = arrange(space, purposes.flatMap((purpose) => RECIPES[purpose](order)), isPassage ? PASSAGE.hall : PASSAGE.least)
  const commands = commandsFor(project, room, layout)
  return commands.length > 0 ? { label: `Meubles : ${room.name}`, commands } : null
}

function commandsFor(project: Project, { id: room, storey }: Room, { places }: Layout): Command[] {
  let count = 0
  const newId = (): Id => {
    do count++
    while (find(project.elements, `${room}-item-${count}`))
    return `${room}-item-${count}`
  }
  return places.flatMap(({ items }) => items).map(({ at, ...item }) => ({
    do: 'add', to: 'elements', entry: { id: newId(), type: 'item', storey, ...item, at: cleaned(at) },
  }))
}
