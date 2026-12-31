import type { Id, Point, Project } from '../../core/types'
import { contains } from '../../plan/polygon'
import type { Scene } from '../../view/types'
import { middleOf, type Box } from '../framing'

type Room = Scene['rooms'][number]

/** Where a visitor stands on a storey: at the place asked for when it is in a room, or in the middle of the nearest one. */
export function placeOn(scene: Scene, storey: Id, asked: Point | null, near = asked): Room['at'] | null {
  const rooms = scene.rooms.filter((room) => room.storey === storey)
  const within = asked && rooms.find(({ boundary }) => boundary && contains({ outer: [...boundary], holes: [] }, asked))
  if (within) return [asked[0], asked[1], within.at[2]]
  const gap = ({ at: [x, y] }: Room) => (near ? Math.hypot(x - near[0], y - near[1]) : 0)
  return rooms.sort((a, b) => gap(a) - gap(b))[0]?.at ?? null
}

/** The first storey above the ground, or the highest one of a building that is all below. */
export function groundOf({ storeys }: Scene): Id | null {
  const floors = [...storeys].sort((a, b) => a.order - b.order)
  return (floors.find(({ order }) => order >= 0) ?? floors.at(-1))?.id ?? null
}

/** The middle of the first door in an external wall. */
export function entranceOf({ elements }: Project, boxes: ReadonlyMap<Id, Box>, storey: Id): Point | null {
  for (const element of Object.values(elements)) {
    if (element.type !== 'opening' || element.kind !== 'door' || element.storey !== storey) continue
    const wall = elements[element.wall]
    const box = boxes.get(element.id)
    if (wall?.type !== 'wall' || !wall.external || !box) continue
    const [x, y] = middleOf(box)
    return [x, y]
  }
  return null
}
