import type { Point } from '../../core/types'
import { signedArea, type Polygon } from '../../plan/polygon'

/** Leaves out the points that are nearer than `limit` to a line between those that stay. */
export function simpler(ring: readonly Point[], limit: number): Point[] {
  const first = ring[0]
  if (!first || ring.length < 5) return [...ring]
  // The two ends of a ring are its first point and the one farthest from it.
  let far = 0
  ring.forEach((point, i) => { if (gap(point, first) > gap(ring[far]!, first)) far = i })
  const kept = [...between(ring, 0, far, limit), ...between([...ring, first], far, ring.length, limit)]
  return kept.length < 3 ? [...ring] : kept
}

export const simplerPolygon = ({ outer, holes }: Polygon, limit: number): Polygon =>
  ({ outer: simpler(outer, limit), holes: holes.map((hole) => simpler(hole, limit)) })

const gap = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])

/** The points to keep from one end, without the other. */
function between(line: readonly Point[], from: number, to: number, limit: number): Point[] {
  const kept: Point[] = []
  const left: Array<[number, number]> = [[from, to]]
  for (let piece = left.pop(); piece; piece = left.pop()) {
    const [start, end] = piece
    const [a, b] = [line[start]!, line[end]!]
    const length = gap(a, b) || 1
    let [worst, at] = [limit, -1]
    for (let i = start + 1; i < end; i++) {
      const point = line[i]!
      const away = gap(a, b) === 0 ? gap(point, a) : Math.abs((point[0] - a[0]) * (b[1] - a[1]) - (point[1] - a[1]) * (b[0] - a[0])) / length
      if (away > worst) [worst, at] = [away, i]
    }
    if (at < 0) kept.push(a)
    else left.push([at, end], [start, at])
  }
  return kept
}

/** What lies in the square of this half-width around the centre. Pieces that separate stay joined along its edge. */
export function clipped(polygons: readonly Polygon[], reach: number): Polygon[] {
  return polygons.flatMap(({ outer, holes }) => {
    const edge = clippedRing(outer, reach)
    return edge.length < 3 ? [] : [{ outer: edge, holes: holes.map((hole) => clippedRing(hole, reach)).filter((hole) => hole.length >= 3) }]
  })
}

function clippedRing(ring: Point[], reach: number): Point[] {
  let points = ring
  for (const [axis, sign] of [[0, 1], [0, -1], [1, 1], [1, -1]] as const) {
    const inside = (point: Point) => reach - sign * point[axis]
    points = points.flatMap((point, i) => {
      const before = points[(i || points.length) - 1]!
      const [from, to] = [inside(before), inside(point)]
      const share = from / (from - to)
      const crossing: Point[] = from >= 0 === to >= 0 ? [] : [[before[0] + (point[0] - before[0]) * share, before[1] + (point[1] - before[1]) * share]]
      return to >= 0 ? [...crossing, point] : crossing
    })
  }
  return Math.abs(signedArea(points)) > 0.01 ? points : []
}

/** A line as wide as it is drawn: one rectangle for each stretch, longer at both ends so that the turns are filled. */
export function bandsOf(line: readonly Point[], width: number): Polygon[] {
  const half = width / 2
  return line.slice(1).flatMap((to, i) => {
    const from = line[i]!
    const long = gap(from, to)
    if (long < 1e-6) return []
    const [x, y] = [((to[0] - from[0]) / long) * half, ((to[1] - from[1]) / long) * half]
    const [back, front] = [[from[0] - x * 0.4, from[1] - y * 0.4], [to[0] + x * 0.4, to[1] + y * 0.4]] as const
    return [{ outer: [[back[0] + y, back[1] - x], [front[0] + y, front[1] - x], [front[0] - y, front[1] + x], [back[0] - y, back[1] + x]], holes: [] }]
  })
}
