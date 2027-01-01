import { arrivesOn } from '../core/stairs'
import { neighbour } from '../core/storeys'
import type { Id, Point, Stair } from '../core/types'
import { heightOf } from '../core/values'
import { wellsOver } from '../core/wells'
import { flatten, projectRooms, type Polygon } from '../plan'
import { boxOf, contains } from '../plan/polygon'
import { polygonOf } from '../plan/rooms'
import { isSloped } from '../shapes/roofs'
import { edgesOutside } from './cut-marks'
import { alone } from './doubles'
import { line } from './paper'
import type { PlanStorey } from './plan-storey'
import { partsOf, region, ringsOf } from './region'
import type { Mark, Spot } from './types'

/** A limit between two rooms: dash, gap, dot and gap, in millimetres of paper. */
const DASH_DOT = [5, 1.2, 0.5, 1.2] as const

export interface PlanFloor {
  /** Above level 0,00, when it is known. */
  height: number | undefined
  polygons: Polygon[]
}

/** The floors of a storey, one for each height. */
export function floorsOf({ project, of, above }: PlanStorey): PlanFloor[] {
  const slabs = of('slab').map((slab) => ({ ...slab, key: above(slab.top)?.toFixed(3) }))
  return [...new Map(slabs.map(({ key, top }) => [key, top]))].map(([key, top]) => ({
    height: heightOf(project, top),
    polygons: region(slabs.filter((slab) => slab.key === key).flatMap(({ outline, holes }) => polygonOf(outline, holes) ?? [])),
  }))
}

/** The marks of the floors, with a cross in the voids. */
export const floorMarks = (plan: PlanStorey, floors: readonly PlanFloor[], terraces: readonly Polygon[], covers: readonly Polygon[]): Mark[] =>
  [...floorEdges(plan, floors, terraces, covers), ...voidMarks(plan, floors)]

/** The edges of the floors and of the lower flat roofs that are seen, the limits between the rooms and, dashed, what hangs above. `covers` hides them. */
export function floorEdges(plan: PlanStorey, floors: readonly PlanFloor[], terraces: readonly Polygon[], covers: readonly Polygon[]): Mark[] {
  const { project, storey, cut, of, above, onPaper, shape } = plan
  const under = (id: Id | undefined) => of('roof', id ?? '').filter((roof) => !isSloped(roof)).flatMap(({ outline, holes, top }) => {
    const [polygon, height] = [polygonOf(outline, holes), above(top)]
    return polygon ? [{ polygon, height }] : []
  })
  const isSeen = ({ height }: { height: number | undefined }) => height !== undefined && height <= cut
  const own = under(storey.id)
  const seen = own.filter(isSeen).map(({ polygon }) => polygon)
  const hanging = own.filter((roof) => !isSeen(roof)).map(({ polygon }) => polygon)
  const lower = under(neighbour(project, storey, -1)?.id).filter(isSeen).map(({ polygon }) => polygon)
  const overhead = region(of('slab', neighbour(project, storey, 1)?.id ?? '').flatMap(({ outline, holes }) => polygonOf(outline, holes) ?? []))
  const floor = floors.flatMap(({ polygons }) => polygons)
  const edges = [...floors.flatMap(({ polygons }) => edgesOutside('edge', polygons, covers, onPaper)), ...edgesOutside('edge', seen, covers, onPaper)]
  return [
    ...region(terraces, covers).map((polygon): Mark => ({ kind: 'area', ink: 'finish', rings: ringsOf(shape(polygon)) })),
    ...edges,
    ...edgesOutside('far-edge', lower, [...covers, ...floor], onPaper),
    ...edgesOutside('above', overhead, covers, onPaper),
    ...edgesOutside('above', hanging, covers, onPaper),
    ...of('limit').flatMap(({ path }) => partsOf(flatten(path, false), covers, 'outside')).flatMap((part) => alone(onPaper(part), edges)).flatMap(dashDot),
  ]
}

/** A cross in the voids, and in the holes of the floor that are neither for a void, nor for a stair, nor for a lift. */
export function voidMarks({ project, storey, elements, of, onPaper }: PlanStorey, floors: readonly PlanFloor[]): Mark[] {
  const voids = of('room').filter(({ use }) => use === 'void')
  const shapes = voids.length === 0 ? undefined : projectRooms(project)
  const isOfStorey = (stair: Stair) => stair.storey === storey.id || arrivesOn(project, stair, storey) || wellsOver(project, stair, storey, of('slab')).length > 0
  const taken = [...voids.map(({ at }) => at), ...elements.flatMap((element) =>
    element.type === 'stair' ? (isOfStorey(element) ? element.path.points : []) : element.type === 'lift' ? element.outline.points : [])]
  const holes = region(floors.flatMap(({ polygons }) => polygons)).flatMap(({ holes }) => holes).filter((hole) => !taken.some((at) => contains({ outer: hole, holes: [] }, at)))
  return [
    ...voids.flatMap(({ id }) => crossIn(shapes?.get(id)?.boundary ?? null)),
    ...holes.flatMap((hole) => {
      const half = Math.floor(hole.length / 2)
      return hole.slice(0, half).map((from, i): Point[] => [from, hole[i + half]!])
    }),
  ].map((points) => line('far-edge', onPaper(points)))
}

/** The diagonals of the box along the longest side of a place, as far as they are in it. */
function crossIn(place: Polygon | null): Point[][] {
  if (!place) return []
  const sides = place.outer.map((from, i): Point => {
    const to = place.outer[(i + 1) % place.outer.length]!
    return [to[0] - from[0], to[1] - from[1]]
  })
  const [dx, dy] = sides.reduce((a, b) => (Math.hypot(...b) > Math.hypot(...a) + 1e-6 ? b : a))
  const length = Math.hypot(dx, dy)
  const turned = ([x, y]: Point, turn: 1 | -1): Point => [(x * dx + turn * y * dy) / length, (y * dx - turn * x * dy) / length]
  const { minX, minY, maxX, maxY } = boxOf(place.outer.map((point) => turned(point, 1)))
  return ([[[minX, minY], [maxX, maxY]], [[minX, maxY], [maxX, minY]]] as Point[][])
    .flatMap((diagonal) => partsOf(diagonal.map((point) => turned(point, -1)), [place], 'inside'))
}

function dashDot(points: readonly Spot[]): Mark[] {
  const marks: Spot[][] = []
  let [part, left]: [number, number] = [0, DASH_DOT[0]]
  let current: Spot[] = [points[0]!]
  const end = () => {
    if (part % 2 === 0 && current.length > 1) marks.push(current)
  }
  points.slice(1).forEach((to, i) => {
    let from = points[i]!
    for (let length = Math.hypot(to[0] - from[0], to[1] - from[1]); length > 0;) {
      const step = Math.min(left, length)
      const next: Spot = [from[0] + ((to[0] - from[0]) * step) / length, from[1] + ((to[1] - from[1]) * step) / length]
      current.push(next)
      length -= step
      left -= step
      from = next
      if (left > 1e-9) continue
      end()
      part = (part + 1) % DASH_DOT.length
      left = DASH_DOT[part]!
      current = [next]
    }
  })
  end()
  return marks.map((mark) => line('edge', mark))
}
