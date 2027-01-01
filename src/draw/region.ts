import type { Point } from '../core/types'
import { arrange, edgesOf } from '../plan/arrangement'
import { boxesMeet, boxOf, contains, type Polygon } from '../plan/polygon'

/** Lines closer than this are the same line, in metres. */
const NEAR = 1e-5
/** The arrangement joins points that are 1e-7 apart. Seen a hundred times smaller, points up to NEAR are joined. */
const SHRUNK = 0.01
/** How far from an edge its two sides are looked at, once shrunk. */
const BESIDE = 1e-6

/** The outline of several polygons taken together, less others. Polygons that touch become one. */
export function region(polygons: readonly Polygon[], without: readonly Polygon[] = []): Polygon[] {
  if (polygons.length === 0) return []
  const placed = (list: readonly Polygon[]) => list.map((polygon) => {
    const small = scaled(polygon, SHRUNK)
    return { polygon: small, box: boxOf(small.outer) }
  })
  const [all, taken] = [placed(polygons), placed(without)]
  const isIn = (list: ReturnType<typeof placed>, x: number, y: number) => list.some(({ polygon, box }) =>
    x >= box.minX && x <= box.maxX && y >= box.minY && y <= box.maxY && contains(polygon, [x, y]))
  const inside = (x: number, y: number) => isIn(all, x, y) && !isIn(taken, x, y)
  const lines = [...all, ...taken].flatMap(({ polygon }) => edgesOf(polygon))
  const { faces } = arrange(lines, ([x, y], [dx, dy]) =>
    inside(x - dy * BESIDE, y + dx * BESIDE) !== inside(x + dy * BESIDE, y - dx * BESIDE))
  return faces().flatMap((face) => (inside(...face.inside) ? [scaled(face.polygon, 1 / SHRUNK)] : []))
}

const scaled = ({ outer, holes }: Polygon, by: number): Polygon => {
  const ring = (points: Point[]) => points.map(([x, y]): Point => [x * by, y * by])
  return { outer: ring(outer), holes: holes.map(ring) }
}

export const ringsOf = ({ outer, holes }: Polygon): Point[][] => [outer, ...holes]

/**
 * The parts of a line that are inside one of the polygons, edges included, or the parts that are outside all of them.
 * `nearness` is how far from an edge a line still runs along it, in the unit of the points.
 */
export function partsOf(points: readonly Point[], polygons: readonly Polygon[], side: 'inside' | 'outside', nearness = NEAR): Point[][] {
  const around = boxOf(points)
  const near = polygons.filter((polygon) => boxesMeet(around, boxOf(polygon.outer), nearness))
  const parts: Point[][] = []
  for (let i = 1; i < points.length; i++) {
    const from = points[i - 1]!
    const to = points[i]!
    const stops = [0, ...near.flatMap((polygon) => ringsOf(polygon).flatMap((ring) => meetings(from, to, ring))), 1].sort((a, b) => a - b)
    const at = (t: number): Point => (t === 0 ? from : t === 1 ? to : [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t])
    const length = Math.hypot(to[0] - from[0], to[1] - from[1])
    for (let k = 1; k < stops.length; k++) {
      const [start, end] = [stops[k - 1]!, stops[k]!]
      if ((end - start) * length <= nearness) continue
      const isInside = near.some((polygon) => contains(polygon, at((start + end) / 2), nearness))
      if (isInside !== (side === 'inside')) continue
      const last = parts.at(-1)
      const [a, b] = [at(start), at(end)]
      const before = last?.at(-1)
      if (before && Math.hypot(before[0] - a[0], before[1] - a[1]) <= nearness) last!.push(b)
      else parts.push([a, b])
    }
  }
  return parts
}

/** Where a ring crosses or touches a segment, between 0 and 1 along it. */
function meetings(from: Point, to: Point, ring: readonly Point[]): number[] {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]]
  const length = Math.hypot(dx, dy)
  if (length === 0) return []
  const sides = ring.map(([x, y]) => (dx * (y - from[1]) - dy * (x - from[0])) / length)
  const found: number[] = []
  const add = (x: number, y: number) => {
    const t = ((x - from[0]) * dx + (y - from[1]) * dy) / (length * length)
    if (t > 0 && t < 1) found.push(t)
  }
  ring.forEach(([x, y], i) => {
    const [bx, by] = ring[(i + 1) % ring.length]!
    const [a, b] = [sides[i]!, sides[(i + 1) % ring.length]!]
    if (Math.abs(a) <= NEAR) add(x, y)
    else if (Math.abs(b) > NEAR && a > 0 !== b > 0) add(x + ((bx - x) * a) / (a - b), y + ((by - y) * a) / (a - b))
  })
  return found
}
