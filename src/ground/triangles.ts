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
  /** For each point, the end of one of its edges that have a triangle on their left. */
  const spoke: number[] = []
  const count = points.length
  const key = (a: number, b: number) => a * count + b
  const turn = (a: number, b: number, c: number) => turnOf(points[a]!, points[b]!, points[c]!)
  const put = (a: number, b: number, c: number) => {
    apex.set(key(a, b), c)
    apex.set(key(b, c), a)
    apex.set(key(c, a), b)
    spoke[a] = b
    spoke[b] = c
    spoke[c] = a
  }
  const flip = (a: number, b: number, c: number, d: number) => {
    apex.delete(key(a, b))
    apex.delete(key(b, a))
    put(a, d, c)
    put(d, b, c)
  }

  const hull = sweep(points, turn, put)
  const fixed = new Set<number>()
  const side = (a: number, b: number) => key(Math.min(a, b), Math.max(a, b))
  settle([...apex.keys()])
  if (apex.size > 0) for (const [a, b] of lines) straighten(a, b)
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
      if (c === undefined || d === undefined || fixed.has(side(a, b))) continue
      if (!isInCircle(points[a]!, points[b]!, points[c]!, points[d]!) || turn(a, d, c) <= FLAT || turn(d, b, c) <= FLAT) continue
      flip(a, b, c, d)
      edges.push(key(a, d), key(d, b), key(b, c), key(c, a))
    }
  }

  /** Makes a line an edge, in as many parts as it meets points: flips what crosses it, until nothing does. */
  function straighten(from: number, to: number) {
    for (let a = from; a !== to;) {
      const { crossed: waiting, end } = crossedFrom(a, to)
      // Each edge in the way goes in a few turns. Two lines that cross would never end: the second one then stays out.
      for (let left = 10 * waiting.length ** 2; waiting.length > 0 && left > 0; left--) {
        const [c, d] = waiting.shift()!
        const [e, f] = [apex.get(key(c, d))!, apex.get(key(d, c))!]
        if (fixed.has(side(c, d)) || turn(c, f, e) <= 0 || turn(f, d, e) <= 0) {
          waiting.push([c, d])
          continue
        }
        flip(c, d, e, f)
        if (crosses(a, end, e, f)) waiting.push([e, f])
      }
      if (waiting.length === 0) fixed.add(side(a, end))
      a = end
    }
  }

  /** The edges that a line crosses, from a point up to the next point that lies on it. */
  function crossedFrom(a: number, to: number): { crossed: Array<readonly [number, number]>; end: number } {
    const crossed: Array<readonly [number, number]> = []
    const [[ax, ay], [bx, by]] = [points[a]!, points[to]!]
    const length = Math.hypot(bx - ax, by - ay)
    const isOn = (p: number) => {
      const along = ((points[p]![0] - ax) * (bx - ax) + (points[p]![1] - ay) * (by - ay)) / length
      return p === to || (Math.abs(turn(a, to, p)) < ON_LINE * length && along > 0 && along < length)
    }
    const around = spoke[a] === undefined ? [] : spokesOf(a)
    const next = around.find(isOn)
    if (next !== undefined) return { crossed, end: next }
    const first = around.find((p) => {
      const q = apex.get(key(a, p))
      return q !== undefined && turn(a, to, p) < 0 && turn(a, to, q) > 0 && turn(a, p, q) > 0
    })
    if (first === undefined) return { crossed, end: to }
    let [right, left] = [first, apex.get(key(a, first))!]
    // There are fewer than three edges for each point.
    while (crossed.length < 3 * count) {
      crossed.push([right, left])
      const ahead = apex.get(key(left, right))
      if (ahead === undefined || isOn(ahead)) return { crossed, end: ahead ?? to }
      if (turn(a, to, ahead) < 0) right = ahead
      else left = ahead
    }
    return { crossed: [], end: to }
  }

  /** The ends of the edges that leave a point. */
  function spokesOf(a: number): number[] {
    const first = spoke[a]!
    const found = [first]
    for (let b = apex.get(key(a, first)); b !== undefined && b !== first; b = apex.get(key(a, b))) found.push(b)
    if (apex.get(key(a, found.at(-1)!)) === first) return found
    for (let b = apex.get(key(first, a)); b !== undefined; b = apex.get(key(b, a))) found.push(b)
    return found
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
  /** The neighbours of each point of the hull. */
  const [after, before]: [number[], number[]] = [[], []]
  const join = (a: number, b: number) => {
    after[a] = b
    before[b] = a
  }
  let last = -1
  for (const p of order) {
    if (last < 0) {
      const side = line.length < 2 ? 0 : turn(line[0]!, line.at(-1)!, p)
      if (Math.abs(side) <= FLAT) {
        line.push(p)
        continue
      }
      if (side < 0) line = line.reverse()
      for (let i = 1; i < line.length; i++) put(line[i - 1]!, line[i]!, p)
      const hull = [...line, p]
      hull.forEach((a, i) => join(a, hull[(i + 1) % hull.length]!))
      last = p
      continue
    }
    // The sides that it sees are around the point before it, which is the furthest to the right.
    const sees = (a: number) => turn(a, after[a]!, p) < -FLAT
    let [start, end] = [last, last]
    while (sees(before[start]!)) start = before[start]!
    while (sees(end)) end = after[end]!
    if (start === end) continue
    for (let a = start; a !== end; a = after[a]!) put(after[a]!, a, p)
    join(start, p)
    join(p, end)
    last = p
  }
  if (last < 0) return [...line, ...line.slice(1, -1).reverse()]
  const hull = [last]
  for (let a = after[last]!; a !== last; a = after[a]!) hull.push(a)
  return hull
}

/** Whether d lies inside the circle through a, b and c, by more than rounding. */
function isInCircle([ax, ay]: Point, [bx, by]: Point, [cx, cy]: Point, [dx, dy]: Point): boolean {
  const [px, py, qx, qy, rx, ry] = [ax - dx, ay - dy, bx - dx, by - dy, cx - dx, cy - dy]
  const [p, q, r] = [px * px + py * py, qx * qx + qy * qy, rx * rx + ry * ry]
  const value = px * (qy * r - q * ry) - py * (qx * r - q * rx) + p * (qx * ry - qy * rx)
  return value > 1e-9 * (p * q + q * r + r * p)
}
