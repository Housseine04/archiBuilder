import type { Id, Opening, Point, Project } from '../../core/types'
import { find } from '../../core/values'
import { projectRooms } from '../../plan'
import { polygonOf } from '../../plan/rooms'
import { boxOf, contains, gapToRing, type Polygon } from '../../plan/polygon'
import { placesInFront } from '../../shapes/in-front'
import type { Scene } from '../../view/types'
import type { Box } from '../framing'

/** A place where a visitor can stand: in a room, or on the floor of a storey that has none yet. Never in a duct or over a double height. */
export interface Stand {
  storey: Id
  at: readonly [number, number, number]
  boundary: Scene['rooms'][number]['boundary']
}

/** How far a floor may be from the level of its storey, in metres: a threshold, a finish. */
const NEAR = 0.5
/** Places tried on a floor, across and along, and how far from its edge they are looked for first, in metres. */
const TRIED = 11
const INSIDE = [1.5, 0.8, 0.4, 0]

/**
 * Every place to stand. `volumes` are the boxes of the elements that have a volume, because nobody stands on a floor without thickness.
 * `land` is the height of the ground at a place.
 */
export function standsOf({ elements }: Project, { storeys, rooms }: Scene, volumes: ReadonlyMap<Id, Box>, land: (at: Point) => number): Stand[] {
  const floors = Object.values(elements).flatMap((element) => {
    if (element.type !== 'slab' && element.type !== 'roof') return []
    const [box, polygon] = [volumes.get(element.id), polygonOf(element.outline, element.holes)]
    return box && polygon ? [{ top: box.max[2], polygon }] : []
  })
  const isCarried = ([x, y, z]: Stand['at']) => Math.abs(z - land([x, y])) <= NEAR || floors.some(({ top, polygon }) => Math.abs(top - z) <= NEAR && contains(polygon, [x, y]))
  const isVoid = (id: Id) => { const room = elements[id]; return room?.type === 'room' && room.use === 'void' }
  const inRooms = rooms.filter(({ id, at }) => !isVoid(id) && isCarried(at))
  return [
    ...inRooms,
    ...storeys.flatMap(({ id, elevation }): Stand[] => {
      if (elevation === null || inRooms.some(({ storey }) => storey === id)) return []
      const floor = floors.find(({ top }) => Math.abs(top - elevation) <= NEAR)
      const place = floor && placeInside(floor.polygon)
      return place ? [{ storey: id, at: [...place, elevation], boundary: null }] : []
    }),
  ]
}

/** As far from the edges as there is room for, near the middle. */
function placeInside(polygon: Polygon): Point | null {
  const { minX, minY, maxX, maxY } = boxOf(polygon.outer)
  const middle: Point = [(minX + maxX) / 2, (minY + maxY) / 2]
  const steps = Array.from({ length: TRIED }, (_, i) => (i + 0.5) / TRIED)
  const places = steps.flatMap((u) => steps.map((v): Point => [minX + (maxX - minX) * u, minY + (maxY - minY) * v]))
    .sort((a, b) => Math.hypot(a[0] - middle[0], a[1] - middle[1]) - Math.hypot(b[0] - middle[0], b[1] - middle[1]))
  for (const margin of INSIDE) {
    const found = places.find((place) => contains(polygon, place, -margin))
    if (found) return found
  }
  return null
}

/** Where a visitor stands on a storey: at the place asked for when it is in a room. Else in the room of the place `near`, or in the nearest one. */
export function placeOn(stands: readonly Stand[], storey: Id, asked: Point | null, near = asked): Stand['at'] | null {
  const here = stands.filter((stand) => stand.storey === storey)
  const roomAt = (at: Point | null) => (at ? here.find(({ boundary }) => boundary && contains({ outer: [...boundary] as Point[], holes: [] }, at)) : undefined)
  const within = roomAt(asked)
  if (asked && within) return [asked[0], asked[1], within.at[2]]
  const gap = ({ at: [x, y], boundary }: Stand) => (!near ? 0 : boundary ? gapToRing(boundary, ...near) : Math.hypot(x - near[0], y - near[1]))
  return (roomAt(near) ?? here.sort((a, b) => gap(a) - gap(b))[0])?.at ?? null
}

/** A visit starts this far from people, or nobody sees anything but a shoulder, and this far from the walls. Between the places that are tried. In metres. */
const PEOPLE = { far: 2.5, wall: 0.5, step: 0.25 }

/** The same place, or the nearest one in the same room that is far enough from everybody. In a small room, the one that is the furthest. */
export function awayFrom(people: readonly Point[], stands: readonly Stand[], start: Stand['at']): Stand['at'] {
  const gap = ([x, y]: Point) => Math.min(Infinity, ...people.map((one) => Math.hypot(one[0] - x, one[1] - y)))
  const boundary = stands.find(({ at, boundary }) => boundary && at[2] === start[2] && contains({ outer: [...boundary] as Point[], holes: [] }, [start[0], start[1]]))?.boundary
  if (!boundary || gap([start[0], start[1]]) >= PEOPLE.far) return start
  const room: Polygon = { outer: [...boundary] as Point[], holes: [] }
  const { minX, minY, maxX, maxY } = boxOf(room.outer)
  const places: Point[] = []
  for (let x = minX + PEOPLE.wall; x <= maxX - PEOPLE.wall; x += PEOPLE.step) {
    for (let y = minY + PEOPLE.wall; y <= maxY - PEOPLE.wall; y += PEOPLE.step) if (contains(room, [x, y], -PEOPLE.wall)) places.push([x, y])
  }
  const moved = ([x, y]: Point) => Math.hypot(x - start[0], y - start[1])
  const [best] = places.sort((a, b) => Math.min(gap(b), PEOPLE.far) - Math.min(gap(a), PEOPLE.far) || moved(a) - moved(b))
  return best ? [...best, start[2]] : start
}

/** The first storey above the ground where one can stand, or the highest one of a building that is all below. */
export function groundOf({ storeys }: Scene, stands: readonly Stand[]): Id | null {
  const floors = storeys.filter(({ id }) => stands.some(({ storey }) => storey === id)).sort((a, b) => a.order - b.order)
  return (floors.find(({ order }) => order >= 0) ?? floors.at(-1))?.id ?? null
}

/** Just inside the first door through which one comes in from outside. A door to a terrace or a loggia only counts when there is no other. */
export function entranceOf(project: Project, boxes: ReadonlyMap<Id, Box>, storey: Id): Point | null {
  const terraces = [...projectRooms(project)].flatMap(([id, { boundary }]) => {
    const room = project.elements[id]
    return boundary && room?.type === 'room' && room.storey === storey && room.use === 'terrace' ? [boundary] : []
  })
  const doors = Object.values(project.elements).filter((element): element is Opening => element.type === 'opening' && element.kind === 'door' && element.storey === storey && boxes.has(element.id))
  const inFrontOf = placesInFront(project)
  const entrances = doors.flatMap((door) => {
    const places = inFrontOf(door)
    const [inside, outside] = [places.find(({ isOutside }) => !isOutside), places.find(({ isOutside }) => isOutside)]
    return inside && outside ? [{ at: inside.at, isToTerrace: terraces.some((terrace) => contains(terrace, outside.at)) }] : []
  })
  return (entrances.find(({ isToTerrace }) => !isToTerrace) ?? entrances[0])?.at ?? null
}

/**
 * Where a visit of a storey begins: at the place that the architect chose, looking `towards`, as long as a room is still around it.
 * Else in the room under or over `from` for who comes from another storey, or behind the front door.
 */
export function startOn(project: Project, stands: readonly Stand[], boxes: ReadonlyMap<Id, Box>, storey: Id, from?: Point): { at: Stand['at']; towards?: number } | null {
  const chosen = find(project.storeys, storey)?.visit
  const kept = chosen && placeOn(stands, storey, chosen.at)
  if (chosen && kept && kept[0] === chosen.at[0] && kept[1] === chosen.at[1]) return { at: kept, towards: chosen.towards }
  const at = from ? placeOn(stands, storey, from) : placeOn(stands, storey, null, entranceOf(project, boxes, storey))
  return at && { at }
}
