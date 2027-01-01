<<<<<<< ours
import { arrivesOn } from '../core/stairs'
import type { Point, Stair } from '../core/types'
=======
import type { Id, Point, Stair } from '../core/types'
import { heightOf } from '../core/values'
>>>>>>> theirs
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

/** The stairs of half a storey end beside the floor, where one sees them from both sides. In metres. */
const HALF = 2

/** The flights that arrive from the other part of a split level. */
export const halfFlightsTo = (subject: Subject, floor: FloorOf): Stair[] => stairsTo(subject, floor).filter(({ storey }) => {
  const from = subject.storeys.find((one) => one.storey.id === storey)
  return from !== undefined && Math.abs(floor.level - from.level) < HALF
})

export const stairsTo = ({ project }: Subject, { storey }: FloorOf): Stair[] =>
  Object.values(project.elements).filter((element): element is Stair => element.type === 'stair' && arrivesOn(project, element, storey))

<<<<<<< ours
/** How one goes through a storey: from the door, or from the stair by which one comes up or down, to the next stair and to the rooms where one stays. */
export function waysOn(subject: Subject, floor: FloorOf, doors: readonly Polygon[]): Point[][] {
=======
export interface Ways {
  ways: Point[][]
  /** Rooms where no door leads. */
  unreached: Id[]
}

/** How one goes through a storey: from the door, or from the stair that arrives, to the next stair and to the rooms where one stays. */
export function waysOn(subject: Subject, floor: FloorOf, doors: readonly Polygon[]): Ways {
>>>>>>> theirs
  const { project } = subject
  const [door] = entrancesOf(subject).filter(({ opening }) => opening.storey === floor.storey.id)
  const [[arrival], [first, second]] = [stairsTo(subject, floor), stairsFrom(subject, floor)]
  const before = door ? [along(door.at, door.out, SHOWN.outside)] : arrival ? part(arrival, 'last') : first ? part(first, 'first').reverse() : []
  const start = door ? along(door.at, door.out, -0.2) : before.pop()
  if (!start) return { ways: [], unreached: [] }

  const rooms = [...floor.rooms].filter(([id]) => {
    const room = project.elements[id]
    return room?.type === 'room' && room.use === 'interior'
  })
  const walk = walkFrom(start, [...rooms.map(([, boundary]) => boundary), ...doors])
  const next = door || arrival ? first : second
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
