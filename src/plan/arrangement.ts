import type { Point } from '../core/types'
import { boxOf, contains, isInBox, signedArea, tidy, type Box, type Polygon } from './polygon'

/** Points closer than this are the same point. */
const SAME = 1e-7
/** Side of the squares in which points are looked up. */
const CELL = 1e-3

export interface Line {
  points: readonly Point[]
  closed: boolean
  /** Any number, given back by `midpointsOf`. */
  owner?: number
  /** Of what the line separates, the side to keep: the one of this point. */
  keep?: Point
}

/** The plane cut by a set of lines. */
export interface Arrangement {
  /** The closed region that contains a point. Null when the point is outside every closed line. */
  faceAt(point: Point): Polygon | null
  /** Every closed region, each with a point just inside its edge. */
  faces(): Array<{ polygon: Polygon; inside: Point }>
  /** The middle of each piece that the other lines cut out of an owner's lines. */
  midpointsOf(owner: number): Point[]
}

interface Region {
  points: Point[]
  box: Box
  area: number
  /** The connected set of lines it belongs to. */
  group: number
  polygon: Polygon
}

/** Lines cut wherever they meet. Edge e runs from vertex `from[e]` to vertex `to[e]`. */
interface Net {
  xs: number[]
  ys: number[]
  from: number[]
  to: number[]
  owners: number[][]
  /** The edges at each vertex: 2e when edge e leaves it, 2e + 1 when edge e arrives. */
  around: number[][]
}

/**
 * Cuts the plane along lines that may cross, touch or overlap. Loose ends are ignored.
 * `keep` can drop pieces of line once they are cut, from the middle of the piece, its direction and the owners of its lines.
 */
export function arrange(lines: readonly Line[], keep?: (middle: Point, direction: Point, owners: readonly number[]) => boolean): Arrangement {
  const net = cut(lines)
  const { xs, ys, from, to, owners } = net
  const middle = (e: number): Point => [(xs[from[e]!]! + xs[to[e]!]!) / 2, (ys[from[e]!]! + ys[to[e]!]!) / 2]

  if (keep) {
    for (let e = 0; e < from.length; e++) {
      const dx = xs[to[e]!]! - xs[from[e]!]!
      const dy = ys[to[e]!]! - ys[from[e]!]!
      const length = Math.hypot(dx, dy)
      if (!keep(middle(e), [dx / length, dy / length], owners[e]!)) drop(net, e)
    }
  }
  prune(net)
  sortByAngle(net)
  const cycles = cyclesOf(net)
  const groupOf = groups(net)

  const regions: Region[] = []
  const rims: { points: Point[]; group: number }[] = []
  for (const cycle of cycles) {
    const points = cycle.map((v): Point => [xs[v]!, ys[v]!])
    const area = signedArea(points)
    const group = groupOf(cycle[0]!)
    if (area > 0) regions.push({ points, box: boxOf(points), area, group, polygon: { outer: points, holes: [] } })
    else rims.push({ points, group })
  }
  const smallestAround = (point: Point, notIn: number) => {
    let best: Region | undefined
    for (const region of regions) {
      if (region.group === notIn || (best && best.area <= region.area) || !isInBox(region.box, point)) continue
      if (contains({ outer: region.points, holes: [] }, point)) best = region
    }
    return best
  }
  if (rims.length > 1) {
    for (const rim of rims) smallestAround(rim.points[0]!, rim.group)?.polygon.holes.push(rim.points)
  }
  return {
    faceAt(point) {
      const region = smallestAround(point, -1)
      return region ? tidied(region.polygon) : null
    },
    faces: () =>
      regions.map(({ points, polygon }) => {
        const [a, b] = points as [Point, Point]
        const reach = (10 * SAME) / Math.hypot(b[0] - a[0], b[1] - a[1])
        const inside: Point = [
          (a[0] + b[0]) / 2 - (b[1] - a[1]) * reach,
          (a[1] + b[1]) / 2 + (b[0] - a[0]) * reach,
        ]
        return { polygon: tidied(polygon), inside }
      }),
    midpointsOf: (owner) => owners.flatMap((list, e) => (list.includes(owner) ? [middle(e)] : [])),
  }
}

/**
 * Cuts a polygon, and gives the part that contains a point. A line that is not closed must cross the whole polygon.
 * Null when the point is outside, or on the wrong side of a line that says what it keeps.
 * Straight cuts through a convex polygon, by far the most frequent, do not need an arrangement.
 */
export function cutAlong(polygon: Polygon, lines: readonly Line[]): (point: Point) => Polygon | null {
  if (lines.length === 0) return () => tidied(polygon)
  if (polygon.holes.length === 0 && isConvex(polygon.outer) && lines.every(isStraight)) {
    return (point) => {
      const outer = lines.reduce((ring, { points, keep }) => clip(ring, points[0]!, points.at(-1)!, keep ?? point), polygon.outer)
      return outer.length < 3 ? null : { outer: tidy(outer), holes: [] }
    }
  }
  const { faceAt } = arrange([...edgesOf(polygon), ...lines])
  return (point) => (lines.every((line) => isKept(line, point)) ? faceAt(point) : null)
}

const tidied = ({ outer, holes }: Polygon): Polygon => ({ outer: tidy(outer), holes: holes.map(tidy) })

const turn = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])

function isConvex(ring: readonly Point[]): boolean {
  return ring.every((point, i) => turn(point, ring[(i + 1) % ring.length]!, ring[(i + 2) % ring.length]!) > -1e-12)
}

/** Whether a point is on the side that a line keeps. */
function isKept({ points, keep }: Line, point: Point): boolean {
  return !keep || turn(points[0]!, points.at(-1)!, point) * turn(points[0]!, points.at(-1)!, keep) > 0
}

function isStraight({ points, closed }: Line): boolean {
  const last = points.at(-1)!
  return !closed && points.every((point) => Math.abs(turn(points[0]!, last, point)) < 1e-9)
}

/** The part of a convex ring on the same side of a line as a point. */
function clip(ring: readonly Point[], a: Point, b: Point, inside: Point): Point[] {
  const scale = Math.sign(turn(a, b, inside)) / Math.hypot(b[0] - a[0], b[1] - a[1])
  const depth = (point: Point) => scale * turn(a, b, point)
  const kept: Point[] = []
  let before = ring.at(-1)!
  for (const point of ring) {
    const d = depth(point)
    const e = depth(before)
    if (Math.min(d, e) < -SAME && Math.max(d, e) > SAME) {
      const t = e / (e - d)
      kept.push([before[0] + (point[0] - before[0]) * t, before[1] + (point[1] - before[1]) * t])
    }
    if (d >= -SAME) kept.push(point)
    before = point
  }
  return kept
}

/** The outline of several polygons taken together, whether they overlap, touch or are apart. */
export const union = (polygons: readonly Polygon[]): Polygon[] =>
  where(polygons, (point) => polygons.some((polygon) => contains(polygon, point)))

/** The places where something is so, when it only changes at the edges of some polygons. */
export function where(polygons: readonly Polygon[], isSo: (point: Point) => boolean): Polygon[] {
  const reach = 10 * SAME
  const arrangement = arrange(polygons.flatMap(edgesOf), ([x, y], [dx, dy]) => {
    return isSo([x - dy * reach, y + dx * reach]) !== isSo([x + dy * reach, y - dx * reach])
  })
  return arrangement.faces().flatMap((face) => (isSo(face.inside) ? [face.polygon] : []))
}

export function edgesOf(polygon: Polygon): Line[] {
  return [polygon.outer, ...polygon.holes].map((points) => ({ points, closed: true }))
}

function startOf({ from, to }: Net, half: number): number {
  return half & 1 ? to[half >> 1]! : from[half >> 1]!
}

function drop(net: Net, edge: number): void {
  for (const half of [2 * edge, 2 * edge + 1]) {
    const list = net.around[startOf(net, half)]!
    list.splice(list.indexOf(half), 1)
  }
}

/** Removes the lines that lead nowhere. */
function prune(net: Net): void {
  for (let v = 0; v < net.around.length; v++) {
    let at = v
    while (net.around[at]!.length === 1) {
      const half = net.around[at]![0]!
      at = startOf(net, half ^ 1)
      drop(net, half >> 1)
    }
  }
}

function sortByAngle(net: Net): void {
  const { xs, ys, around } = net
  // Grows with the angle, from 0 to 4, without trigonometry.
  const slope = (half: number) => {
    const dx = xs[startOf(net, half ^ 1)]! - xs[startOf(net, half)]!
    const dy = ys[startOf(net, half ^ 1)]! - ys[startOf(net, half)]!
    const r = dx / (Math.abs(dx) + Math.abs(dy))
    return dy >= 0 ? 1 - r : 3 + r
  }
  for (const list of around) if (list.length > 2) list.sort((a, b) => slope(a) - slope(b))
}

/** The vertices around each region, with the region on the left. The rim of a group of lines runs clockwise. */
function cyclesOf(net: Net): number[][] {
  const { from, around } = net
  for (;;) {
    const next: number[] = new Array(2 * from.length).fill(-1)
    for (const list of around) {
      for (let i = 0; i < list.length; i++) next[list[i]! ^ 1] = list[(i || list.length) - 1]!
    }
    const cycles: number[][] = []
    const cycleOf: number[] = new Array(next.length).fill(-1)
    for (let first = 0; first < next.length; first++) {
      if (next[first] === -1 || cycleOf[first] !== -1) continue
      const cycle: number[] = []
      for (let half = first; cycleOf[half] === -1; half = next[half]!) {
        cycleOf[half] = cycles.length
        cycle.push(startOf(net, half))
      }
      cycles.push(cycle)
    }
    // A line with the same region on both sides bounds nothing.
    let clean = true
    for (let e = 0; e < from.length; e++) {
      if (cycleOf[2 * e] === -1 || cycleOf[2 * e] !== cycleOf[2 * e + 1]) continue
      drop(net, e)
      clean = false
    }
    if (clean) return cycles
    prune(net)
  }
}

/** Numbers the connected sets of lines, and tells to which one a vertex belongs. */
function groups(net: Net): (vertex: number) => number {
  const parent = net.xs.map((_, v) => v)
  const root = (v: number): number => {
    while (parent[v] !== v) v = parent[v] = parent[parent[v]!]!
    return v
  }
  net.around.forEach((list, v) => {
    for (const half of list) parent[root(v)] = root(startOf(net, half ^ 1))
  })
  return root
}

/** Splits lines wherever they meet, and merges the pieces that coincide. */
function cut(lines: readonly Line[]): Net {
  const xs: number[] = []
  const ys: number[] = []
  const vertex = vertexFinder(xs, ys)
  // Edge e of the given lines runs from vertex a[e] to vertex b[e].
  const a: number[] = []
  const b: number[] = []
  const ownerOf: number[] = []
  for (const { points, closed, owner = -1 } of lines) {
    const ids = points.map(([x, y]) => vertex(x, y))
    for (let i = closed ? 0 : 1; i < ids.length; i++) {
      const before = ids[(i || ids.length) - 1]!
      if (before === ids[i]) continue
      a.push(before)
      b.push(ids[i]!)
      ownerOf.push(owner)
    }
  }

  const n = a.length
  const left: number[] = []
  const right: number[] = []
  const low: number[] = []
  const high: number[] = []
  /** Unit direction of each edge. */
  const ux: number[] = []
  const uy: number[] = []
  const length: number[] = []
  for (let e = 0; e < n; e++) {
    const x = xs[a[e]!]!
    const y = ys[a[e]!]!
    const dx = xs[b[e]!]! - x
    const dy = ys[b[e]!]! - y
    const size = Math.sqrt(dx * dx + dy * dy)
    left.push(dx < 0 ? x + dx : x)
    right.push(dx < 0 ? x : x + dx)
    low.push(dy < 0 ? y + dy : y)
    high.push(dy < 0 ? y : y + dy)
    ux.push(dx / size)
    uy.push(dy / size)
    length.push(size)
  }

  const stops: number[][] = []
  const stop = (e: number, v: number) => {
    const list = stops[e]
    if (list) list.push(v)
    else stops[e] = [v]
  }
  /** Signed distance from vertex v to the line of edge e. */
  const side = (e: number, v: number) => ux[e]! * (ys[v]! - ys[a[e]!]!) - uy[e]! * (xs[v]! - xs[a[e]!]!)
  const along = (e: number, v: number) => ux[e]! * (xs[v]! - xs[a[e]!]!) + uy[e]! * (ys[v]! - ys[a[e]!]!)
  const touch = (e: number, v: number, distance: number) => {
    if (distance > SAME || distance < -SAME || v === a[e] || v === b[e]) return
    const t = along(e, v)
    if (t > 0 && t < length[e]!) stop(e, v)
  }

  const order = a.map((_, e) => e).sort((e, f) => left[e]! - left[f]!)
  for (let i = 0; i < n; i++) {
    const e = order[i]!
    const reach = right[e]! + SAME
    const bottom = low[e]! - SAME
    const top = high[e]! + SAME
    for (let j = i + 1; j < n; j++) {
      const f = order[j]!
      if (left[f]! > reach) break
      if (low[f]! > top || high[f]! < bottom) continue
      const fa = side(e, a[f]!)
      const fb = side(e, b[f]!)
      if ((fa > SAME && fb > SAME) || (fa < -SAME && fb < -SAME)) continue
      const ea = side(f, a[e]!)
      const eb = side(f, b[e]!)
      if ((ea > SAME && eb > SAME) || (ea < -SAME && eb < -SAME)) continue
      touch(e, a[f]!, fa)
      touch(e, b[f]!, fb)
      touch(f, a[e]!, ea)
      touch(f, b[e]!, eb)
      const least = Math.min(Math.abs(fa), Math.abs(fb), Math.abs(ea), Math.abs(eb))
      if (least <= SAME) continue
      const t = (fa / (fa - fb)) * length[f]!
      const v = vertex(xs[a[f]!]! + ux[f]! * t, ys[a[f]!]! + uy[f]! * t)
      stop(e, v)
      stop(f, v)
    }
  }

  const net: Net = { xs, ys, from: [], to: [], owners: [], around: xs.map(() => []) }
  const add = (u: number, v: number, owner: number) => {
    if (u === v) return
    for (const half of net.around[u]!) {
      if (startOf(net, half ^ 1) !== v) continue
      net.owners[half >> 1]!.push(owner)
      return
    }
    const e = net.from.length
    net.from.push(u)
    net.to.push(v)
    net.owners.push([owner])
    net.around[u]!.push(2 * e)
    net.around[v]!.push(2 * e + 1)
  }
  for (let e = 0; e < n; e++) {
    let at = a[e]!
    const list = stops[e]
    if (list) {
      if (list.length > 1) list.sort((u, v) => along(e, u) - along(e, v))
      for (const v of list) {
        add(at, v, ownerOf[e]!)
        at = v
      }
    }
    add(at, b[e]!, ownerOf[e]!)
  }
  return net
}

/** Numbers points in the order they come. Points that are the same get the same number. */
function vertexFinder(xs: number[], ys: number[]): (x: number, y: number) => number {
  const cells = new Map<number, number[]>()
  // Different squares may share a key, because the points themselves are compared.
  const key = (i: number, j: number) => Math.imul(i, 73856093) ^ Math.imul(j, 19349663)
  return (x, y) => {
    const right = Math.floor((x + SAME) / CELL)
    const top = Math.floor((y + SAME) / CELL)
    for (let i = Math.floor((x - SAME) / CELL); i <= right; i++) {
      for (let j = Math.floor((y - SAME) / CELL); j <= top; j++) {
        const cell = cells.get(key(i, j))
        if (!cell) continue
        for (const v of cell) if (Math.abs(xs[v]! - x) <= SAME && Math.abs(ys[v]! - y) <= SAME) return v
      }
    }
    const home = key(Math.floor(x / CELL), Math.floor(y / CELL))
    const cell = cells.get(home)
    if (cell) cell.push(xs.length)
    else cells.set(home, [xs.length])
    ys.push(y)
    return xs.push(x) - 1
  }
}

export { cut, sortByAngle, startOf, type Net }
