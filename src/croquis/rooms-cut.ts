import type { Id, Point, SectionLine } from '../core/types'
import { region } from '../draw/region'
import { crossed, viewOf } from '../draw/section-plane'
import { contains, type Polygon } from '../plan/polygon'
import { ceilingOver, type FloorOf, type Subject } from './subject'

/** A room where a section goes through it, in metres of the section. */
export interface RoomCut {
  id: Id
  from: number
  to: number
  level: number
  /** What the plane shows of it, up to what is over it. */
  space: Polygon
  isVoid: boolean
}

/** Places across a room where one looks at what is over it. */
const PLACES = [0.1, 0.3, 0.5, 0.7, 0.9]
/** Two rooms this close have only a wall between them, in metres. */
const WALL = 1

export function roomsCut(subject: Subject, floor: FloorOf, section: SectionLine, poche: readonly Polygon[]): RoomCut[] {
  const view = viewOf(section)
  const spans = [...floor.rooms].flatMap(([id, boundary]) => {
    const room = subject.project.elements[id]
    return room?.type !== 'room' || room.use === 'terrace' ? [] : crossed(section, view, boundary).map(([from, to]) => ({ id, from, to, isVoid: room.use === 'void' }))
  }).sort((a, b) => a.from - b.from)
  return spans.flatMap((span, i): RoomCut[] => {
    const { from, to } = span
    const ceiling = ceilingOver(subject, floor, PLACES.map((t) => onLine(section, view, from + (to - from) * t)))
    if (ceiling === null) return []
    const [before, after] = [spans[i - 1]?.to ?? -Infinity, spans[i + 1]?.from ?? Infinity]
    // Over a wall that does not reach the roof, and in a door, each room goes as far as the middle of the wall.
    const [left, right] = [from - before < WALL ? (from + before) / 2 : from, after - to < WALL ? (to + after) / 2 : to]
    const spot: Point = [(from + to) / 2, floor.level + 0.4]
    const space = region([{ outer: [[left, floor.level], [right, floor.level], [right, ceiling], [left, ceiling]], holes: [] }], poche).find((one) => contains(one, spot))
    return space ? [{ ...span, level: floor.level, space }] : []
  })
}

/** A place of the plan on the line of a section. */
function onLine({ from: [x, y] }: SectionLine, { right }: ReturnType<typeof viewOf>, across: number): Point {
  const by = across - (x * right[0] + y * right[1])
  return [x + right[0] * by, y + right[1] * by]
}
