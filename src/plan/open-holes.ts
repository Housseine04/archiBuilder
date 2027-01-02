import { of, squareMetres } from '../core/french'
import { lengthOf } from '../core/geometry'
import { pointAt } from '../core/path'
import { roomName } from '../core/room-names'
import type { Element, Id, Path, Point, Project, Room, Warning } from '../core/types'
import { resolve } from '../core/values'
import { area, contains, type Polygon } from './polygon'
import { polygonOf, type RoomShape } from './rooms'

/** A hole smaller than this is for a duct, and hardly changes an area. In square metres. */
const SMALL = 1
/** A hole that is this many times as large as the stairs and the lifts in it is not only for them. */
const LOOSE = 2
/** Parts of the length of a stair where it is looked for in a hole. */
const SAMPLES = [0.1, 0.3, 0.5, 0.7, 0.9]

/** The large holes that count in the area of a room, although nothing fills them: a double height that has no name yet, for example. */
export function openHoles(project: Project, rooms: ReadonlyMap<Id, RoomShape>): Warning[] {
  const elements = Object.values(project.elements)
  const slabs = elements.filter((element) => element.type === 'slab')
  const inside = elements.filter((element): element is Room => element.type === 'room' && element.use === 'interior')
  const fillers = elements.filter((element) => element.type === 'stair' || element.type === 'lift')
  return slabs.flatMap((slab) => slab.holes.flatMap((hole, index): Warning[] => {
    const [polygon, at] = [polygonOf(hole), middleOf(hole)]
    if (!polygon || area(polygon) < SMALL || area(polygon) < LOOSE * takenIn(project, fillers, polygon)) return []
    // The floor of the other half of a split level can be in it.
    const isFloor = slabs.some((other) => other !== slab && other.storey === slab.storey && isOver(polygonOf(other.outline, other.holes), at))
    const room = isFloor ? undefined : inside.find(({ id, storey }) => storey === slab.storey && isOver(rooms.get(id)?.boundary, at))
    return !room ? [] : [{
      id: `open-hole:${slab.id}:${index}`,
      text: `Une trémie de ${squareMetres(area(polygon))} compte dans la surface ${of(roomName(project, room))}. Si c'est un vide, donnez-lui un nom : « Pièce », puis « Vide ».`,
      concerns: [room.id, slab.id],
    }]
  }))
}

/** How much of a hole the stairs and the lifts take. */
const takenIn = (project: Project, elements: readonly Element[], hole: Polygon): number => elements.reduce((sum, element) => {
  if (element.type === 'lift') {
    const shaft = polygonOf(element.outline)
    return shaft && contains(hole, middleOf(element.outline)) ? sum + area(shaft) : sum
  }
  if (element.type !== 'stair') return sum
  const length = lengthOf(element.path)
  return SAMPLES.some((part) => contains(hole, pointAt(element.path, length * part).at)) ? sum + length * (resolve(project, element.width) ?? 0) : sum
}, 0)

const isOver = (polygon: Polygon | null | undefined, at: Point) => !!polygon && contains(polygon, at)

function middleOf({ points }: Path): Point {
  const [x, y] = points.reduce(([a, b], point) => [a + point[0], b + point[1]], [0, 0])
  return [x / points.length, y / points.length]
}
