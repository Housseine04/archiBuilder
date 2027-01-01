import type { Id, Project } from '../core/types'
import { heightOf } from '../core/values'
import { area, type Polygon } from '../plan'
import { union } from '../plan/arrangement'
import { contains } from '../plan/polygon'
import { elementsOf } from '../plan/walls'
import { placedWalls } from '../shapes/storeys'
import type { FloorOf, Subject } from './subject'

/** What a storey covers, walls included. Terraces and loggias are outside. */
export interface Footprint {
  floor: FloorOf
  polygons: Polygon[]
}

/** Smaller than this it is the gap of a drawing, not a part of a building. In square metres. */
const LEAST = 0.05
/** A wall that stops before this part of the height of its storey is low. */
const HIGH = 0.5

/** A low wall, around a terrace for instance: it closes nothing. A wall whose height is not known is not low. */
export function goesRound(project: Project, { level, ceiling }: FloorOf, id: Id): boolean {
  const wall = project.elements[id]
  const high = wall?.type === 'wall' ? heightOf(project, wall.top) : undefined
  return high !== undefined && ceiling !== null && high - level <= (ceiling - level) * HIGH
}

/** What each storey covers on the plan, and all of them together. */
export function footprintsOf({ project, storeys }: Subject): { storeys: Footprint[]; whole: Polygon[] } {
  const own = storeys.flatMap((floor): Footprint[] => {
    const walls = [...placedWalls(project, floor.storey.id)].flatMap(([id, { shape }]) => (shape.ok && !goesRound(project, floor, id) ? [shape.outline] : []))
    if (walls.length === 0) return []
    const terraces = elementsOf(project, floor.storey.id, 'room').filter(({ use }) => use === 'terrace')
    const isOutside = (hole: Polygon['outer']) => terraces.some(({ at }) => contains({ outer: hole, holes: [] }, at))
    const polygons = union(walls).map(({ outer, holes }) => ({ outer, holes: holes.filter(isOutside) }))
    return [{ floor, polygons: union(polygons).filter((polygon) => area(polygon) > LEAST) }]
  })
  return { storeys: own, whole: union(own.flatMap(({ polygons }) => polygons)) }
}
