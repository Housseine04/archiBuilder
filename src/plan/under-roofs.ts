import { memo } from '../core/memo'
import { depthOf, floorUnder } from '../core/solids'
import type { Id, Point, Project, Roof, Room, Slab } from '../core/types'
import { find, heightOf, known } from '../core/values'
import { areaUnder, lowerThan, roofOf, type Surface } from '../roofs'
import { where } from './arrangement'
import { area, boxesMeet, boxOf, contains, type Polygon } from './polygon'
import { polygonOf, survey, type RoomShape } from './rooms'

/** What the sloped roofs over a room do to its area. */
export interface UnderRoofs {
  /** Where the ceiling is too low to count. */
  low: Polygon[]
  /** Where the ceiling is just as high as `settings.headroom`. */
  lines: Array<[Point, Point]>
  /** The area waits for `settings.headroom`. */
  needsHeadroom: boolean
  /** The roofs that are not built yet: the area waits for them. */
  waitsFor: Id[]
}

/** A sloped roof that can be over a room. Without `ceiling` it is not built yet, and has only the outline that was drawn. */
interface Over {
  id: Id
  reach: Polygon[]
  top: number | undefined
  ceiling: Surface | null
}

/** A floor or a flat roof over a room. `low` is its underside. */
interface Cover {
  polygon: Polygon
  low: number
}

/** In metres, then in square metres: less is the trace of a calculation. */
const NEAR = 1e-6
const NOTHING = 1e-4

const kept = memo<Room, RoomShape>()

/** Every room of the building. What a sloped roof leaves too low in it does not count. */
export function projectRooms(project: Project): Map<Id, RoomShape> {
  const { elements, levels, globals, assemblies, storeys } = project
  const shapes = survey(project).flatMap(({ rooms }) => rooms)
  const floors = Object.values(elements).filter((element) => element.type === 'slab' || element.type === 'roof')
  const roofs = floors.filter((floor): floor is Roof => floor.type === 'roof' && isSloped(floor))
  const headroom = known(project.settings.headroom)
  return new Map(shapes.map((shape) => {
    const room = find(elements, shape.id)
    if (roofs.length === 0 || room?.type !== 'room' || room.use !== 'interior' || !shape.boundary || shape.area === null) return [shape.id, shape]
    const { boundary } = shape
    return [shape.id, kept(room, [shape, levels, globals, assemblies, storeys, headroom, ...floors], () => {
      const under = measured(project, room, boundary, roofs, floors, headroom)
      return under ? { ...shape, area: under.counted === null ? null : under.counted - underStairs(shape, under.low), under } : shape
    })]
  }))
}

/** What the stairs left out of a room take of it, where it is high enough to count. */
function underStairs({ stairs = [] }: RoomShape, low: readonly Polygon[]): number {
  if (stairs.length === 0) return 0
  return where([...stairs, ...low], (point) => stairs.some((place) => contains(place, point)) && !low.some((place) => contains(place, point)))
    .reduce((sum, part) => sum + area(part), 0)
}

const isSloped = ({ slopes }: Roof) => Object.keys(slopes).length > 0

/** Null when the slopes change nothing to the area. */
function measured(
  project: Project, room: Room, boundary: Polygon, roofs: readonly Roof[], floors: ReadonlyArray<Slab | Roof>, headroom: number | undefined,
): (UnderRoofs & { counted: number | null }) | null {
  const over = roofs.map((roof) => overOf(project, roof)).filter(({ reach }) => reach.some(({ outer }) => boxesMeet(boxOf(outer), boxOf(boundary.outer))))
  if (over.length === 0) return null
  const floor = floorUnder(project, room) ?? Number.NaN
  // A roof that is all under the floor is the roof of a lower storey.
  const above = over.filter(({ top }) => !(top !== undefined && top <= floor + NEAR))
  const covers = floors.flatMap((one) => coverOf(project, one, floor))

  const waitsFor = above.filter((roof) => !roof.ceiling && isSeen(roof, boundary, covers)).map(({ id }) => id)
  const ceilings = above.filter(({ ceiling }) => ceiling)
  const needsHeadroom = headroom === undefined && ceilings.some((roof) => isSeen(roof, boundary, covers))
  if (needsHeadroom || waitsFor.length > 0) return { counted: null, low: [], lines: [], needsHeadroom, waitsFor }
  if (headroom === undefined || ceilings.length === 0) return null
  const { counted, low, lines } = areaUnder(boundary, floor, headroom, ceilings.flatMap(({ ceiling }) => ceiling!))
  return low.length === 0 ? null : { counted, low, lines, needsHeadroom, waitsFor }
}

function overOf(project: Project, roof: Roof): Over {
  const answer = roofOf(project, roof)
  if (!answer.ok) return { id: roof.id, reach: [polygonOf(roof.outline, roof.holes) ?? []].flat(), top: undefined, ceiling: null }
  const { ceiling, lines } = answer.made
  return { id: roof.id, ceiling, reach: ceiling.map(({ polygon }) => polygon), top: Math.max(...lines.flatMap(({ from, to }) => [from[2], to[2]])) }
}

function coverOf(project: Project, one: Slab | Roof, floor: number): Cover[] {
  if (one.type === 'roof' && isSloped(one)) return []
  const [polygon, top] = [polygonOf(one.outline, one.holes), heightOf(project, one.top)]
  return polygon && top !== undefined && top > floor + NEAR ? [{ polygon, low: top - (depthOf(project, one) ?? 0) }] : []
}

/** Whether a room sees a roof: where neither a floor nor a flat roof is under it. */
function isSeen({ reach, ceiling }: Over, boundary: Polygon, covers: readonly Cover[]): boolean {
  const hiding = covers.map(({ polygon, low }) => ({
    polygon, dips: !ceiling ? [] : lowerThan(ceiling, low).loops.map(([outer = [], ...holes]): Polygon => ({ outer, holes })),
  }))
  const isHidden = (point: Point) => hiding.some(({ polygon, dips }) => contains(polygon, point) && !dips.some((dip) => contains(dip, point)))
  const seen = where([boundary, ...reach, ...hiding.flatMap(({ polygon, dips }) => [polygon, ...dips])], (point) =>
    contains(boundary, point) && reach.some((polygon) => contains(polygon, point)) && !isHidden(point))
  return seen.some((polygon) => area(polygon) > NOTHING)
}
