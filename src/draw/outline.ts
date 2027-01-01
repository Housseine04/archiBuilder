import type { Point } from '../core/types'
import type { Front, Look } from './faces'
import { SAME, type Picture } from './hidden'

/** One line of a picture, with what is seen on each side of it. No other line touches it between its ends. */
export interface Stroke {
  from: Point
  to: Point
  left: Seen | null
  right: Seen | null
}

export interface Seen {
  front: Front
  depth: number
}

/** How far from a line its two sides are looked at, in metres. */
const BESIDE = 2e-4
/** Side of the squares in which lines are looked up, in metres. */
const CELL = 0.25
/** Two surfaces this close in depth, and turned the same way, are in one plane. */
const FLUSH = 2e-3
const TURNED = 1e-3
/** Depth between neighbouring triangles of a twisted surface, in metres. */
const TWIST = 0.3
/** The flat sides that stand for a round wall are never further from it than this, in metres. */
const ROUNDED = 6e-4

/** Cuts visible lines wherever they meet, draws each of them once, and leaves out those that separate nothing. */
export function strokesOf(lines: readonly [Point, Point][], picture: Picture): Stroke[] {
  const parts = cutWhereTheyMeet(lines)
  const clear = clearOf(parts)
  return parts.flatMap(([from, to]): Stroke[] => {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1])
    const [nx, ny] = [-(to[1] - from[1]) / length, (to[0] - from[0]) / length]
    const [x, y] = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]
    const beside = (side: 1 | -1) => {
      const gap = clear([x, y], [nx * side, ny * side]) * side
      return picture.frontAt([x + nx * gap, y + ny * gap])
    }
    const [left, right] = [beside(1), beside(-1)]
    return isOneSurface(left, right) || goesRound(left, right, [x, y]) ? [] : [{ from, to, left, right }]
  })
}

/** How far to look from a place on a line, straight to one side: halfway to the next line when it is very near. */
function clearOf(parts: readonly [Point, Point][]): (at: Point, towards: Point) => number {
  const cells = new Map<number, [Point, Point][]>()
  const cell = (value: number) => Math.floor(value / CELL)
  const keyOf = (i: number, j: number) => i * 2 ** 20 + j
  for (const part of parts) {
    const [[a, b], [c, d]] = part
    for (let i = cell(Math.min(a, c) - 2 * BESIDE); i <= cell(Math.max(a, c) + 2 * BESIDE); i++) {
      // The heights of the line in this column: a long slanting line has few squares around it.
      const heightAt = (x: number) => b + (d - b) * Math.min(1, Math.max(0, (x - a) / (c - a)))
      const [p, q] = c === a ? [b, d] : [heightAt(i * CELL - 2 * BESIDE), heightAt((i + 1) * CELL + 2 * BESIDE)]
      for (let j = cell(Math.min(p, q) - 2 * BESIDE); j <= cell(Math.max(p, q) + 2 * BESIDE); j++) {
        const list = cells.get(keyOf(i, j))
        if (list) list.push(part)
        else cells.set(keyOf(i, j), [part])
      }
    }
  }
  return ([x, y], [nx, ny]) => {
    let least = 2 * BESIDE
    for (const [[a, b], [c, d]] of cells.get(keyOf(cell(x), cell(y))) ?? []) {
      // Along the line on which one looks, and how far on each side of it the ends are.
      const [p, q] = [(a - x) * ny - (b - y) * nx, (c - x) * ny - (d - y) * nx]
      if (p > 0 === q > 0) continue
      const t = p / (p - q)
      const ahead = (a + (c - a) * t - x) * nx + (b + (d - b) * t - y) * ny
      if (ahead > SAME && ahead < least) least = ahead
    }
    return least / 2
  }
}

function isOneSurface(a: Seen | null, b: Seen | null): boolean {
  if (!a || !b) return a === b
  if (a.front === b.front || isUnderOneStair(a, b)) return true
  return a.front.body.look.key === b.front.body.look.key && Math.abs(a.depth - b.depth) < FLUSH
    && Math.abs(a.front.du - b.front.du) < TURNED && Math.abs(a.front.dv - b.front.dv) < TURNED
}

/** Where two round walls follow each other, or a round one and a straight one, the surface goes on without an edge. */
function goesRound(left: Seen | null, right: Seen | null, [x, y]: Point): boolean {
  if (!left || !right) return false
  const [a, b] = [left.front, right.front]
  const depth = ({ du, dv, d }: Front) => du * x + dv * y + d
  if (a.body.look.key !== b.body.look.key || Math.abs(a.dv) > TURNED || Math.abs(b.dv) > TURNED || Math.abs(depth(a) - depth(b)) > FLUSH) return false
  const width = ({ u, du }: Front) => (Math.max(...u) - Math.min(...u)) * Math.hypot(1, du)
  // Sides of this width, each turned by this angle, stay this far from the arc through their ends.
  return (Math.abs(Math.atan(a.du) - Math.atan(b.du)) * Math.min(width(a), width(b))) / 8 < ROUNDED
}

/** The underside of winding steps is one twisted surface, and the triangles that stand for it are not edges. */
function isUnderOneStair({ front: a, depth }: Seen, { front: b, depth: other }: Seen): boolean {
  if (a.body !== b.body || a.body.look.role !== 'step' || Math.abs(depth - other) >= TWIST) return false
  // A surface turned downwards comes nearer when one looks higher. Close to the inside corner it is almost upright.
  const [lowest, highest] = [Math.min(a.dv, b.dv), Math.max(a.dv, b.dv)]
  if (lowest > -TURNED || highest > TURNED) return false
  const cosine = (a.du * b.du + a.dv * b.dv + 1) / (Math.hypot(a.du, a.dv, 1) * Math.hypot(b.du, b.dv, 1))
  return highest < -TURNED || cosine > 0.7
}

function cutWhereTheyMeet(lines: readonly [Point, Point][]): [Point, Point][] {
  const point = welder()
  // From left to right, so that only lines that share some width are compared.
  const ends = lines.map(([from, to]) => [point(from), point(to)] as const).filter(([a, b]) => a !== b)
    .sort((p, q) => Math.min(p[0][0], p[1][0]) - Math.min(q[0][0], q[1][0]))
  const edge = (value: (line: readonly [Point, Point]) => number) => Float64Array.from(ends, value)
  const [left, right] = [edge(([a, b]) => Math.min(a[0], b[0])), edge(([a, b]) => Math.max(a[0], b[0]) + SAME)]
  const [low, high] = [edge(([a, b]) => Math.min(a[1], b[1]) - SAME), edge(([a, b]) => Math.max(a[1], b[1]))]
  const stops = ends.map((): Point[] => [])
  for (let i = 0; i < ends.length; i++) {
    for (let j = i + 1; j < ends.length && left[j]! <= right[i]!; j++) {
      if (low[i]! <= high[j]! && low[j]! <= high[i]!) meet(ends[i]!, ends[j]!, stops[i]!, stops[j]!, point)
    }
  }

  const numbers = new Map<Point, number>()
  const numberOf = (at: Point) => {
    const number = numbers.get(at) ?? numbers.size
    if (number === numbers.size) numbers.set(at, number)
    return number
  }
  const parts = new Map<number, [Point, Point]>()
  ends.forEach(([a, b], i) => {
    const along = ([x, y]: Point) => (x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])
    const places = [a, ...stops[i]!.sort((p, q) => along(p) - along(q)), b]
    for (let k = 1; k < places.length; k++) {
      const [from, to] = [places[k - 1]!, places[k]!]
      if (from === to) continue
      const [p, q] = [numberOf(from), numberOf(to)]
      const key = Math.min(p, q) * 2 ** 26 + Math.max(p, q)
      if (!parts.has(key)) parts.set(key, [from, to])
    }
  })
  return [...parts.values()]
}

/** Adds to each line the points where the other one touches or crosses it. */
function meet([a, b]: readonly [Point, Point], [c, d]: readonly [Point, Point], onFirst: Point[], onSecond: Point[], point: (at: Point) => Point): void {
  const side = (p: Point, q: Point, at: Point) => ((q[0] - p[0]) * (at[1] - p[1]) - (q[1] - p[1]) * (at[0] - p[0])) / Math.hypot(q[0] - p[0], q[1] - p[1])
  const touch = (p: Point, q: Point, at: Point, distance: number, stops: Point[]) => {
    if (Math.abs(distance) > 2 * SAME || at === p || at === q) return
    const t = ((at[0] - p[0]) * (q[0] - p[0]) + (at[1] - p[1]) * (q[1] - p[1])) / ((q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2)
    if (t > 0 && t < 1) stops.push(at)
  }
  const [sc, sd] = [side(a, b, c), side(a, b, d)]
  if ((sc > 2 * SAME && sd > 2 * SAME) || (sc < -2 * SAME && sd < -2 * SAME)) return
  const [sa, sb] = [side(c, d, a), side(c, d, b)]
  if ((sa > 2 * SAME && sb > 2 * SAME) || (sa < -2 * SAME && sb < -2 * SAME)) return
  touch(a, b, c, sc, onFirst)
  touch(a, b, d, sd, onFirst)
  touch(c, d, a, sa, onSecond)
  touch(c, d, b, sb, onSecond)
  if (Math.min(Math.abs(sa), Math.abs(sb), Math.abs(sc), Math.abs(sd)) <= 2 * SAME) return
  const t = sc / (sc - sd)
  const crossing = point([c[0] + (d[0] - c[0]) * t, c[1] + (d[1] - c[1]) * t])
  onFirst.push(crossing)
  onSecond.push(crossing)
}

/** Gives the same point for places that are too close to be told apart. */
function welder(): (at: Point) => Point {
  const size = 4 * SAME
  const cells = new Map<number, Point[]>()
  const keyOf = (i: number, j: number) => (i + 2 ** 25) * 2 ** 26 + j + 2 ** 25
  return ([x, y]) => {
    const [i, j] = [Math.floor(x / size), Math.floor(y / size)]
    const [nextI, nextJ] = [x / size - i > 0.5 ? i + 1 : i - 1, y / size - j > 0.5 ? j + 1 : j - 1]
    for (const key of [keyOf(i, j), keyOf(nextI, j), keyOf(i, nextJ), keyOf(nextI, nextJ)]) {
      const near = cells.get(key)?.find((one) => Math.hypot(one[0] - x, one[1] - y) <= 1.5 * SAME)
      if (near) return near
    }
    const at: Point = [x, y]
    const own = cells.get(keyOf(i, j))
    if (own) own.push(at)
    else cells.set(keyOf(i, j), [at])
    return at
  }
}

/** The outlines of everything that has the same look. Filled with the even-odd rule, they cover exactly what is seen of it. */
export function ringsByLook(strokes: readonly Stroke[]): Map<Look, Point[][]> {
  const looks = new Map<string, { look: Look; edges: [Point, Point][] }>()
  const add = (look: Look, from: Point, to: Point) => {
    const found = looks.get(look.key) ?? { look, edges: [] }
    found.edges.push([from, to])
    looks.set(look.key, found)
  }
  for (const { from, to, left, right } of strokes) {
    const [a, b] = [left?.front.body.look, right?.front.body.look]
    if (a?.key === b?.key) continue
    if (a) add(a, from, to)
    if (b) add(b, to, from)
  }
  return new Map([...looks.values()].map(({ look, edges }) => [look, chained(edges)]))
}

/** Edges as closed rings. Where one is missing, because what it borders was too thin to be seen, the ring goes straight on to the nearest place that misses one. */
function chained(edges: [Point, Point][]): Point[][] {
  const next = new Map<Point, Point[]>()
  /** How many more edges leave a place than arrive there. */
  const more = new Map<Point, number>()
  for (const [from, to] of edges) {
    const list = next.get(from)
    if (list) list.push(to)
    else next.set(from, [to])
    more.set(from, (more.get(from) ?? 0) + 1)
    more.set(to, (more.get(to) ?? 0) - 1)
  }
  const open = [...more].flatMap(([at, count]) => Array.from({ length: Math.max(0, count) }, () => at))
  const nearest = ([x, y]: Point): Point | undefined => {
    const gaps = open.map((at) => Math.hypot(at[0] - x, at[1] - y))
    return open.splice(gaps.indexOf(Math.min(...gaps)), 1)[0]
  }
  const rings: Point[][] = []
  for (const [start, list] of next) {
    while (list.length > 0) {
      const ring = [start]
      let at = list.pop()!
      while (at !== start) {
        ring.push(at)
        const after: Point | undefined = next.get(at)?.pop() ?? nearest(at)
        if (!after) break
        at = after
      }
      rings.push(straightened(ring))
    }
  }
  return rings.filter((ring) => ring.length > 2)
}

/** Without the points that lie on a straight side. */
function straightened(ring: Point[]): Point[] {
  return ring.filter(([x, y], i) => {
    const [ax, ay] = ring.at(i - 1)!
    const [bx, by] = ring[(i + 1) % ring.length]!
    return Math.abs((x - ax) * (by - ay) - (y - ay) * (bx - ax)) > 1e-9
  })
}
