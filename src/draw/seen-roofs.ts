import type { Point, Project, Roof } from '../core/types'
import { polygonOf } from '../plan/rooms'
import type { Polygon } from '../plan/polygon'
import { roofOf, type BuiltRoof, type Dormer, type RoofLine, type Spot as Place, type Surface } from '../roofs'
import { dormerWindows, type DormerWindow } from '../shapes/dormers'
import { coverOf, isSloped, spanOf } from '../shapes/roofs'
import { partsOf } from './region'

/** An edge that is this near to a height, in metres, is at it. */
const LEVEL = 1e-6

/** A sloped roof in plan. */
export interface PlanRoof {
  roof: Roof
  built: BuiltRoof
  lowest: number
  highest: number
  /** Its underside, as far as its top goes. */
  ceiling: Surface
  edges: RoofEdge[]
  windows: DormerWindow[]
  /** What its dormers and its windows take of its slopes. */
  taken: Polygon[]
}

/** A line of a roof, of its dormers or of its windows. */
export interface RoofEdge {
  kind: RoofLine['kind'] | 'window'
  from: Place
  to: Place
}

/** A sloped roof that is not built yet. The reason is in French, ready to follow "n'est pas dessiné : ". */
export interface WaitingRoof {
  roof: Roof
  outline: Polygon | null
  reason: string
}

/** The sloped roofs of the building. */
export function slopedRoofs(project: Project): { built: PlanRoof[]; waiting: WaitingRoof[] } {
  const built: PlanRoof[] = []
  const waiting: WaitingRoof[] = []
  for (const roof of Object.values(project.elements)) {
    if (roof.type !== 'roof' || !isSloped(roof)) continue
    const answer = roofOf(project, roof)
    if (!answer.ok) {
      waiting.push({ roof, outline: polygonOf(roof.outline, roof.holes), reason: answer.reason })
      continue
    }
    const { made } = answer
    built.push({
      roof, built: made, ceiling: coverOf(made), ...spanOf(made), edges: edgesOf(made), windows: dormerWindows(project, roof, made.dormers).windows,
      taken: [...made.dormers.map(seenFromAbove), ...made.windows.map(({ outside: corners }): Polygon => ({ outer: corners.map(([x, y]): Point => [x, y]), holes: [] }))],
    })
  }
  return { built, waiting }
}

/** Every line that one sees from above. What a dormer covers is not among them. */
function edgesOf({ lines, dormers, windows }: BuiltRoof): RoofEdge[] {
  const covers = dormers.map(seenFromAbove)
  return [
    ...lines.flatMap((edge) => outside(edge, covers)),
    ...dormers.flatMap((dormer) => dormer.lines),
    ...windows.flatMap(({ outside: corners }) => corners.map((from, i): RoofEdge => ({ kind: 'window', from, to: corners[(i + 1) % 4]! }))),
  ]
}

const seenFromAbove = ({ lines }: Dormer): Polygon => ({ outer: hullOf(lines.flatMap(({ from, to }) => [from, to])), holes: [] })

/** The parts of an edge where no shape covers it. */
function outside(edge: RoofEdge, covers: readonly Polygon[]): RoofEdge[] {
  const { from, to } = edge
  const length = Math.hypot(to[0] - from[0], to[1] - from[1])
  if (covers.length === 0 || length === 0) return [edge]
  const spot = ([x, y]: Point): Place => [x, y, from[2] + (to[2] - from[2]) * (Math.hypot(x - from[0], y - from[1]) / length)]
  return partsOf([[from[0], from[1]], [to[0], to[1]]], covers, 'outside').map((part) => ({ ...edge, from: spot(part[0]!), to: spot(part.at(-1)!) }))
}

/** The edges under a height, or those over it. One that goes through it is cut there. */
export function edgesAt(edges: readonly RoofEdge[], height: number, side: 'under' | 'over'): RoofEdge[] {
  const isKept = (z: number) => (side === 'under' ? z <= height + LEVEL : z > height + LEVEL)
  return edges.flatMap((edge) => {
    const { from, to } = edge
    if (isKept(from[2]) === isKept(to[2])) return isKept(from[2]) ? [edge] : []
    const t = (height - from[2]) / (to[2] - from[2])
    const middle: Place = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, height]
    return [isKept(from[2]) ? { ...edge, to: middle } : { ...edge, from: middle }]
  })
}

/** The convex outline of some points. A dormer seen from above is convex. */
function hullOf(points: readonly Place[]): Point[] {
  const sorted = points.map(([x, y]): Point => [x, y]).sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const half = (list: readonly Point[]) => list.reduce<Point[]>((hull, point) => {
    while (hull.length > 1 && turn(hull.at(-2)!, hull.at(-1)!, point) <= 0) hull.pop()
    return [...hull, point]
  }, []).slice(0, -1)
  return [...half(sorted), ...half(sorted.toReversed())]
}

const turn = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
