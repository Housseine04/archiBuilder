import type { Id, Opening, Point, Project } from '../core/types'
import { find, heightOf, resolve } from '../core/values'
import { pathLength, pointAt } from '../plan'
import { contains, type Polygon } from '../plan/polygon'
import { polygonOf } from '../plan/rooms'
import { outdoorSides, placedWalls } from './storeys'

/** A place in front of the middle of an opening, on one side of its wall. */
export interface InFront {
  at: Point
  isOutside: boolean
}

/** How far from the face of a wall one looks at what is in front of an opening. In metres. */
const AWAY = 0.1
/** A floor can be this much over a sill that belongs to it, as a threshold that is lower. In metres. */
const THRESHOLD = 0.3

/** Gives the two places in front of an opening. Before its own place is known, they are in front of the middle of its wall. */
export function placesInFront(project: Project): (opening: Opening) => InFront[] {
  const storeys = new Map<Id, { walls: ReturnType<typeof placedWalls>; sides: ReturnType<typeof outdoorSides> }>()
  const on = (storey: Id) => {
    const found = storeys.get(storey) ?? { walls: placedWalls(project, storey), sides: outdoorSides(project, storey) }
    storeys.set(storey, found)
    return found
  }
  return (opening) => {
    const wall = find(project.elements, opening.wall)
    if (wall?.type !== 'wall') return []
    const [position, width] = [resolve(project, opening.position), resolve(project, opening.width)]
    const { at: [x, y], direction: [dx, dy] } = pointAt(wall.path, position === undefined ? pathLength(wall.path) / 2 : position + (width ?? 0) / 2)
    const { walls, sides } = on(wall.storey)
    const [offsets, outdoors] = [walls.get(wall.id)?.offsets ?? [], sides.get(wall.id)]
    const place = (aside: number, isOutside = false): InFront => ({ at: [x - dy * aside, y + dx * aside], isOutside })
    return [place((offsets[0] ?? 0) + AWAY, outdoors?.left), place((offsets.at(-1) ?? 0) - AWAY, outdoors?.right)]
  }
}

export interface Floor {
  polygon: Polygon
  top: number
}

export const floorsOf = (project: Project): Floor[] => Object.values(project.elements).flatMap((element) => {
  const top = element.type === 'slab' ? heightOf(project, element.top) : undefined
  const polygon = element.type === 'slab' && top !== undefined ? polygonOf(element.outline, element.holes) : null
  return polygon ? [{ polygon, top: top! }] : []
})

/** The floor from which one measures up to a height at some places: the highest one under it, or else the level of a storey. */
export function floorUnder(project: Project, floors: readonly Floor[], places: readonly Point[], height: number, storey: Id): number | undefined {
  const under = floors.filter(({ polygon, top }) => top <= height + THRESHOLD && places.some((at) => contains(polygon, at))).map(({ top }) => top)
  return under.length > 0 ? Math.max(...under) : heightOf(project, { level: find(project.storeys, storey)?.level ?? '' })
}
