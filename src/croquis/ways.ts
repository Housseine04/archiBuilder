import type { Id, Point, Stair } from '../core/types'
import { heightOf } from '../core/values'
import { flatten, pointAt } from '../plan'
import { area, type Polygon } from '../plan/polygon'
import { elementsOf } from '../plan/walls'
import { walkFrom } from './route'
import { roleOf } from './serving'
import { entrancesOf, type FloorOf, type Subject } from './subject'

/** To the rooms where one stays, the largest first. */
const ROOMS = 2
/** How much of a stair is walked on the drawing, and how far outside the door the way begins, in metres. */
const SHOWN = { stair: 1.6, outside: 1.2 }

export const stairsFrom = ({ project }: Subject, { storey }: FloorOf): Stair[] => elementsOf(project, storey.id, 'stair')

export const stairsTo = ({ project }: Subject, { level }: FloorOf): Stair[] =>
  Object.values(project.elements).filter((element): element is Stair => {
    if (element.type !== 'stair') return false
    const top = heightOf(project, element.to)
    return top !== undefined && Math.abs(top - level) < 0.01
  })

export interface Ways {
  ways: Point[][]
  /** Rooms where no door leads. */
  unreached: Id[]
}

/** How one goes through a storey: from the door, or from the stair that arrives, to the next stair and to the rooms where one stays. */
export function waysOn(subject: Subject, floor: FloorOf, doors: readonly Polygon[]): Ways {
  const { project } = subject
  const [door] = entrancesOf(subject).filter(({ opening }) => opening.storey === floor.storey.id)
  const [arrival] = stairsTo(subject, floor)
  const before = door ? [along(door.at, door.out, SHOWN.outside)] : arrival ? part(arrival, 'last') : []
  const start = door ? along(door.at, door.out, -0.2) : before.pop()
  if (!start) return { ways: [], unreached: [] }

  const rooms = [...floor.rooms].filter(([id]) => {
    const room = project.elements[id]
    return room?.type === 'room' && room.use !== 'terrace'
  })
  const walk = walkFrom(start, [...rooms.map(([, boundary]) => boundary), ...doors])
  const [next] = stairsFrom(subject, floor)
  const flight = next ? part(next, 'first') : []
  const goals = [
    ...(next ? [{ room: null, goal: next.path.points[0]!, after: flight.slice(1) }] : []),
    ...rooms.filter(([id]) => roleOf(subject, id) !== 'serving').sort(([, a], [, b]) => area(b) - area(a)).slice(0, ROOMS).flatMap(([id]) => {
      const room = project.elements[id]
      return room?.type === 'room' ? [{ room: id, goal: room.at, after: [] }] : []
    }),
  ]
  const found = goals.map(({ room, goal, after }) => ({ room, after, way: walk.to(goal) }))
  return {
    ways: found.flatMap(({ way, after }) => (way ? [[...before, ...way, ...after]] : [])),
    unreached: found.flatMap(({ way, room }) => (way || room === null ? [] : [room])),
  }
}

const along = ([x, y]: readonly number[], [dx, dy]: Point, by: number): Point => [x! + dx * by, y! + dy * by]

/** The beginning or the end of a stair, in the direction in which one climbs. */
function part({ path }: Stair, which: 'first' | 'last'): Point[] {
  const points = flatten(path, false)
  const length = points.slice(1).reduce((sum, [x, y], i) => sum + Math.hypot(x - points[i]![0], y - points[i]![1]), 0)
  const shown = Math.min(SHOWN.stair, length)
  const from = which === 'first' ? 0 : length - shown
  return [0, 1, 2, 3, 4].map((i) => pointAt(path, from + (shown * i) / 4).at)
}
