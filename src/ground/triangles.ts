import type { Point } from '../core/types'

/** Square metres: three points that make less than this are on one line. */
const FLAT = 1e-9
/** A point this close to a given line is on it. */
const ON_LINE = 1e-6

export type Triangle = readonly [number, number, number]

/** Twice the area of a triangle, positive when it turns anticlockwise. */
export const turnOf = ([ax, ay]: Point, [bx, by]: Point, [cx, cy]: Point) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)

/**
 * Joins points into triangles that cover everything between them, as evenly as possible (Delaunay), with the given lines as edges.
 * The lines may touch but not cross, and no two points are at the same place. `hull` goes around all of it anticlockwise; points on
 * one line have no triangle, and their hull goes there and back.
 */
export function triangulate(points: readonly Point[], lines: ReadonlyArray<readonly [number, number]>): { triangles: Triangle[]; hull: number[] } {
  /** The third corner of the triangle on the left of an edge. */
  const apex = new Map<number, number>()
  const count = points.length
  const key = (a: number, b: number) => a * count + b
  const turn = (a: number, b: number, c: number) => turnOf(points[a]!, points[b]!, points[c]!)
  const put = (a: number, b: number, c: number) => {
    apex.set(key(a, b), c)
    apex.set(key(b, c), a)
    apex.set(key(c, a), b)
  }
  const flip = (a: number, b: number, c: number, d: number) => {
    apex.delete(key(a, b))
    apex.delete(key(b, a))
    put(a, d, c)
    put(d, b, c)
  }

  const hull = sweep(points, turn, put)
  const fixed = new Set<number>()
  settle([...apex.keys()])
  for (const line of lines) for (const [a, b] of splitAt(points, line)) {
    straighten(a, b)
    fixed.add(key(Math.min(a, b), Math.max(a, b)))
  }
  if (lines.length > 0) settle([...apex.keys()])

  const triangles: Triangle[] = []
  for (const [edge, c] of apex) {
    const [a, b] = [Math.floor(edge / count), edge % count]
    if (a < b && a < c) triangles.push([a, b, c])
  }
  return { triangles, hull }

  /** Flips the edges whose triangles are too sharp, until none is left. */
  function settle(edges: number[]) {
    for (let edge = edges.pop(); edge !== undefined; edge = edges.pop()) {
      const [a, b] = [Math.floor(edge / count), edge % count]
      const [c, d] = [apex.get(edge), apex.get(key(b, a))]
      if (c === undefined || d === undefined || fixed.has(key(Math.min(a, b), Math.max(a, b)))) continue
      if (!isInCircle(points[a]!, points[b]!, points[c]!, points[d]!) || turn(a, d, c) <= FLAT || turn(d, b, c) <= FLAT) continue
      flip(a, b, c, d)
      edges.push(key(a, d), key(d, b), key(b, c), key(c, a))
    }
  }

  /** Flips the edges that cross a line, until the line is an edge. */
  function straighten(a: number, b: number) {
    const waiting: Array<readonly [number, number]> = []
    for (const edge of apex.keys()) {
      const [c, d] = [Math.floor(edge / count), edge % count]
      if (c < d && apex.has(key(d, c)) && crosses(a, b, c, d)) waiting.push([c, d])
    }
    for (let edge = waiting.shift(); edge; edge = waiting.shift()) {
      const [c, d] = edge
      const [e, f] = [apex.get(key(c, d))!, apex.get(key(d, c))!]
      if (turn(c, f, e) <= 0 || turn(f, d, e) <= 0) {
        waiting.push(edge)
        continue
      }
      flip(c, d, e, f)
      if (crosses(a, b, e, f)) waiting.push([e, f])
    }
  }

  function crosses(a: number, b: number, c: number, d: number): boolean {
    if (a === c || a === d || b === c || b === d) return false
    return turn(a, b, c) > 0 !== turn(a, b, d) > 0 && turn(c, d, a) > 0 !== turn(c, d, b) > 0
  }
}

/** Adds the points from left to right, each joined to the sides of the hull that it sees. */
function sweep(points: readonly Point[], turn: (a: number, b: number, c: number) => number, put: (a: number, b: number, c: number) => void): number[] {
  const order = points.map((_, i) => i).sort((a, b) => points[a]![0] - points[b]![0] || points[a]![1] - points[b]![1])
  let line: number[] = []
  let hull: number[] = []
  for (const p of order) {
    if (hull.length === 0) {
      const [first, last] = [line[0], line.at(-1)]
      const side = line.length < 2 ? 0 : turn(first!, last!, p)
      if (Math.abs(side) <= FLAT) {
        line.push(p)
        continue
      }
      if (side < 0) line = line.reverse()
      for (let i = 1; i < line.length; i++) put(line[i - 1]!, line[i]!, p)
      hull = [...line, p]
      continue
    }
    const isSeen = hull.map((a, i) => turn(a, hull[(i + 1) % hull.length]!, p) < -FLAT)
    const start = isSeen.findIndex((seen, i) => seen && !isSeen.at(i - 1))
    if (start < 0) continue
    const around = [...hull.slice(start), ...hull.slice(0, start)]
    let end = 0
    while (isSeen[(start + end) % hull.length]) {
      put(around[end + 1]!, around[end]!, p)
      end++
    }
    hull = [around[0]!, p, ...around.slice(end)]
  }
  return hull.length > 0 ? hull : [...line, ...line.slice(1, -1).reverse()]
}

/** Whether d lies inside the circle through a, b and c, by more than rounding. */
function isInCircle([ax, ay]: Point, [bx, by]: Point, [cx, cy]: Point, [dx, dy]: Point): boolean {
  const [px, py, qx, qy, rx, ry] = [ax - dx, ay - dy, bx - dx, by - dy, cx - dx, cy - dy]
  const [p, q, r] = [px * px + py * py, qx * qx + qy * qy, rx * rx + ry * ry]
  const value = px * (qy * r - q * ry) - py * (qx * r - q * rx) + p * (qx * ry - qy * rx)
  return value > 1e-9 * (p * q + q * r + r * p)
}

/** The parts of a line between the points that lie on it. */
function splitAt(points: readonly Point[], [a, b]: readonly [number, number]): Array<readonly [number, number]> {
  const [[ax, ay], [bx, by]] = [points[a]!, points[b]!]
  const [dx, dy] = [bx - ax, by - ay]
  const length = Math.hypot(dx, dy)
  const on = points.flatMap(([x, y], i) => {
    const along = ((x - ax) * dx + (y - ay) * dy) / length
    const aside = Math.abs((x - ax) * dy - (y - ay) * dx) / length
    return i !== a && i !== b && aside < ON_LINE && along > 0 && along < length ? [{ i, along }] : []
  }).sort((one, other) => one.along - other.along)
  const stops = [a, ...on.map(({ i }) => i), b]
  return stops.slice(1).map((stop, i) => [stops[i]!, stop])
}
