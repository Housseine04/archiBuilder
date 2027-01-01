import type { Height, Id, Point, Project, Room } from '../core/types'
import { clean, find, heightOf, known, resolve } from '../core/values'
import { boxOf, contains, isInBox, type Box, type Polygon } from './polygon'
import { polygonOf } from './rings'
import { elementsOf } from './walls'

/** In metres above the level of a storey: what is higher is over the heads, the rest is underfoot. */
export const OVERHEAD = 1.5
/** Floors that differ by less than this are one floor, in metres. */
const SAME_FLOOR = 0.0005

/** One slab as the floor of a room. */
export interface Floor {
  polygon: Polygon
  box: Box
  /** Above the level of the storey. Undefined while it is not known. */
  height: number | undefined
  /** The height as it is given, to compare those that are not known. */
  given: string
}

/** What one walks on around a room, as far as it decides where the room ends. */
export interface Ground {
  /** The height of the floor of the room, above the level of its storey. Undefined while it is not known. */
  height: number | undefined
  floors: Floor[]
  /** The highest floor at a point. */
  at(point: Point): Floor | null
  /** Whether a room ends where one floor stops and another begins, or where there is none. */
  separates(a: Floor | null, b: Floor | null): boolean
}

/** How far a height is above the level of a storey, which may be known when the level itself is not. */
export function aboveStorey(project: Project, storeyId: Id): (height: Height) => number | undefined {
  const level = find(project.storeys, storeyId)?.level ?? ''
  const floor = heightOf(project, { level })
  return (height) => {
    if (height.level === level) return height.offset ? resolve(project, height.offset) : 0
    const high = heightOf(project, height)
    return high === undefined || floor === undefined ? undefined : clean(high - floor)
  }
}

/** The floors around the rooms of a storey, the same for the rooms that are alike. A stairwell is a part of its room, and a void is not. */
export function groundsOf(project: Project, storeyId: Id): (room: Pick<Room, 'use' | 'at'>) => Ground {
  const above = aboveStorey(project, storeyId)
  const voids = elementsOf(project, storeyId, 'room').filter(({ use }) => use === 'void').map(({ at }) => at)
  const slabs = elementsOf(project, storeyId, 'slab')
  const floors = (isKept: (hole: Polygon) => boolean) => slabs.flatMap(({ outline, holes, top }): Floor[] => {
    const polygon = polygonOf(outline, holes.filter((hole) => {
      const ring = polygonOf(hole)
      return ring !== null && isKept(ring)
    }))
    return polygon ? [{ polygon, box: boxOf(polygon.outer), height: above(top), given: JSON.stringify([top.level, top.offset]) }] : []
  }).sort((a, b) => (b.height ?? Infinity) - (a.height ?? Infinity) || 0)
  const outside = floors(() => true)
  const around = (places: readonly Point[]) => floors((hole) => places.some((at) => contains(hole, at)))
  const inside = around(voids)
  const step = known(project.settings.roomStep)

  const made = new Map<string, Ground>()
  return ({ use, at }) => {
    const isTerrace = use === 'terrace'
    const isNew = use === 'void' && !voids.includes(at)
    const all = isTerrace ? outside : isNew ? around([...voids, at]) : inside
    const own = floorAt(all.filter(({ height }) => height === undefined || Math.abs(height) < OVERHEAD), at)
    const height = own ? own.height : 0
    const key = JSON.stringify([isTerrace, isNew && at, own !== null, height ?? null])
    const before = made.get(key)
    if (before) return before
    const floors = all.filter((floor) => {
      if (height === undefined || floor.height === undefined) return true
      // A terrace on the earth does not show the slabs that are under it.
      if (isTerrace && !own && floor.height < 0) return false
      return Math.abs(floor.height - height) < Math.max(OVERHEAD, step ?? 0)
    })
    const ground: Ground = {
      height, floors,
      at: (point) => floorAt(floors, point),
      separates(a, b) {
        if (!a || !b) return a !== b
        if (a.height === undefined || b.height === undefined) return isTerrace && a.given !== b.given
        const gap = clean(Math.abs(a.height - b.height))
        return step === undefined ? isTerrace && gap > SAME_FLOOR : gap >= step
      },
    }
    made.set(key, ground)
    return ground
  }
}

/** Of floors with the highest first, the one at a point. */
const floorAt = (floors: readonly Floor[], point: Point) => floors.find(({ polygon, box }) => isInBox(box, point) && contains(polygon, point)) ?? null
