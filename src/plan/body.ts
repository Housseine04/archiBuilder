import type { Point } from '../core/types'
import { cutAlong, edgesOf, union, type Line } from './arrangement'
import { area, boxesMeet, boxOf, contains, isSame, longestInside, tidy, untilEdge, type Polygon } from './polygon'
import { seamBetween } from './seam'
import { endOf, lineAt, pointIn, ringOf, type End, type Strip } from './strip'

/** What a wall is made of, before its ends are joined to other walls. */
export interface Body {
  id: string
  strips: Strip[]
  /** The faces and layer boundaries, from left to right of the path. */
  offsets: readonly number[]
  /** From base to top. Undefined when it is not known. */
  height: number | undefined
  /** The thickness of the layers left out on both sides, when only the structure is looked at. */
  leftOut: number
}

/** What stops a wall at one of its ends. */
export interface Stop {
  lines: Line[]
  /** Other walls that the wall must not enter. */
  obstacles: Polygon[]
  /** How far the wall is drawn past the end of its path before it is cut. */
  beyond: number
}

/** The part of a body along one strip, once cut. */
export interface Piece {
  strip: Strip
  polygon: Polygon
  before: number
  after: number
}

const MARGIN = 0.001
/** Parts of a length where a point is tried, from the middle to the ends. */
const SAMPLES = [0.5, 0.75, 0.25, 0.9, 0.1, 0.97, 0.03]

export const free: Stop = { lines: [], obstacles: [], beyond: 0 }

export function widthOf({ offsets }: { offsets: readonly number[] }): number {
  return offsets[0]! - offsets.at(-1)!
}

export function endsOf({ strips, offsets }: Body): [start: End, end: End] {
  return [endOf(strips[0]!, offsets, 'start'), endOf(strips.at(-1)!, offsets, 'end')]
}

export function stopAt(end: End, seam: Point[][]): Stop {
  const [dx, dy] = end.direction
  const past = seam.flat().map(([x, y]) => (end.at[0] - x) * dx + (end.at[1] - y) * dy)
  return {
    lines: seam.map((points) => ({ points, closed: false, keep: [points[0]![0] + dx, points[0]![1] + dy] })),
    obstacles: [],
    beyond: Math.max(0, ...past) + MARGIN,
  }
}

/** How a body was cut, with what stopped it then. After a change, most walls are cut as they were. */
const known = new WeakMap<Body, Array<{ first: Stop; last: Stop; pieces: Piece[] }>>()
/** A wall is cut a few times while its ends are settled. */
const KEPT = 4

const isSamePoint = (a: Point | undefined, b: Point | undefined): boolean => a === b || (a !== undefined && b !== undefined && a[0] === b[0] && a[1] === b[1])
const isSameStop = (a: Stop, b: Stop): boolean =>
  a === b || (a.beyond === b.beyond && a.lines.length === b.lines.length && a.obstacles.length === b.obstacles.length
    && a.obstacles.every((obstacle, i) => isSame(obstacle, b.obstacles[i]!))
    && a.lines.every(({ points, keep }, i) => {
      const other = b.lines[i]!
      return points.length === other.points.length && isSamePoint(keep, other.keep) && points.every((point, k) => isSamePoint(point, other.points[k]))
    }))

/** Cuts a body at its ends and at the corners of its own path. */
export function piecesOf(body: Body, first: Stop, last: Stop): Piece[] {
  const before = known.get(body) ?? []
  const same = before.find((cut) => isSameStop(cut.first, first) && isSameStop(cut.last, last))
  if (same) return same.pieces
  const pieces = cut(body, first, last)
  known.set(body, [{ first, last, pieces }, ...before.slice(0, KEPT - 1)])
  return pieces
}

function cut(body: Body, first: Stop, last: Stop): Piece[] {
  const { strips, offsets } = body
  const corners = strips.slice(1).map((next, i): [Stop, Stop] => {
    const x = endOf(strips[i]!, offsets, 'end')
    const y = endOf(next, offsets, 'start')
    const seam = seamBetween(x, y)
    return seam ? [stopAt(x, seam), stopAt(y, seam)] : [free, free]
  })
  const pieces = strips.flatMap((strip, i): Piece[] => {
    const start = i === 0 ? first : corners[i - 1]![1]
    const end = i === strips.length - 1 ? last : corners[i]![0]
    const polygon = cutStrip(strip, offsets, start, end)
    if (!polygon) return []
    const crossing = pathAcross(body, polygon)
    return [{ strip, polygon: (crossing && cutStrip(strip, offsets, start, end, crossing)) ?? polygon, before: start.beyond, after: end.beyond }]
  })
  if (pieces.length > 0) return pieces
  // A wall that lies entirely in others is kept as drawn, so that it does not vanish from the plan.
  return strips.map((strip) => ({
    strip, polygon: { outer: tidy(ringOf(strip, offsets[0]!, offsets.at(-1)!, 0, 0)), holes: [] }, before: 0, after: 0,
  }))
}

/** The path of a wall drawn along one of its faces, when it passes through a part of the wall: the wall never crosses that face. */
function pathAcross({ strips, offsets }: Body, polygon: Polygon): Line | undefined {
  const isOnFace = Math.min(offsets[0]!, -offsets.at(-1)!) < 1e-9
  if (!isOnFace || strips.length < 3) return undefined
  const box = boxOf(polygon.outer)
  const points = strips.flatMap((strip, i) => lineAt(strip, 0).slice(i === 0 ? 0 : 1))
  const isAcross = points.some((to, i) => {
    const from = points[i - 1]
    if (!from || !boxesMeet(boxOf([from, to]), box)) return false
    const length = Math.hypot(to[0] - from[0], to[1] - from[1])
    const [start, end] = longestInside(polygon, from, [(to[0] - from[0]) / length, (to[1] - from[1]) / length], 0, length) ?? [0, 0]
    // Along its own face, the path is only inside by rounding.
    return end - start > MARGIN && contains(polygon, [from[0] + ((to[0] - from[0]) * (start + end)) / 2 / length, from[1] + ((to[1] - from[1]) * (start + end)) / 2 / length], -1e-6)
  })
  return isAcross ? { points, closed: false } : undefined
}

/** The part of a strip between its two ends. Null when nothing is left of it. */
function cutStrip(strip: Strip, offsets: readonly number[], start: Stop, end: Stop, path?: Line): Polygon | null {
  const left = offsets[0]!
  const right = offsets.at(-1)!
  const outer = ringOf(strip, left, right, start.beyond, end.beyond)
  const obstacles = [...start.obstacles, ...end.obstacles]
  const cuts = [...start.lines, ...end.lines, ...obstacles.flatMap(edgesOf), ...(path ? [path] : [])]
  const partAt = cutAlong({ outer, holes: [] }, cuts)
  // What the path cuts off is on its other side: the part to keep touches the face that it follows.
  const face = left < -right ? left + (right - left) * 1e-3 : right + (left - right) * 1e-3
  const offsetsTried = path ? [face] : [(left + right) / 2, left + (right - left) * 0.1, right + (left - right) * 0.1]
  for (const offset of offsetsTried) {
    for (const sample of path ? SAMPLES.map((t) => pointIn(strip, strip.length * t, offset)) : between(strip, offset, start.beyond, end.beyond, cuts)) {
      const part = obstacles.some((obstacle) => contains(obstacle, sample)) ? null : partAt(sample)
      if (part && area(part) > 1e-9) return part
    }
  }
  return null
}

/** The middle of each stretch of a strip between the lines that cut it, the longest first. */
function between(strip: Strip, offset: number, before: number, after: number, cuts: Line[]): Point[] {
  if (!strip.straight) return SAMPLES.map((t) => pointIn(strip, strip.length * t, offset))
  const at = pointIn(strip, 0, offset)
  const { normal } = strip.stations[0]!
  const [dx, dy] = [normal[1], -normal[0]]
  const places = [-before, strip.length + after]
  for (const { points, closed } of cuts) {
    for (let i = closed ? 0 : 1; i < points.length; i++) {
      const [a, b] = [points[(i || points.length) - 1]!, points[i]!]
      const p = (a[0] - at[0]) * dy - (a[1] - at[1]) * dx
      const q = (b[0] - at[0]) * dy - (b[1] - at[1]) * dx
      if (p > 0 === q > 0) continue
      const t = p / (p - q)
      const place = (a[0] + (b[0] - a[0]) * t - at[0]) * dx + (a[1] + (b[1] - a[1]) * t - at[1]) * dy
      if (place > -before && place < strip.length + after) places.push(place)
    }
  }
  places.sort((a, b) => a - b)
  return places.slice(1).map((to, i) => ({ to, from: places[i]! }))
    .sort((a, b) => b.to - b.from - (a.to - a.from))
    .map(({ from, to }) => [at[0] + (dx * (from + to)) / 2, at[1] + (dy * (from + to)) / 2])
}

const outlines = new WeakMap<Piece[], Polygon>()

/** The same pieces give the same polygon again, so that what is made from it can be kept. */
export function outlineOf(pieces: Piece[]): Polygon {
  const outline = outlines.get(pieces) ?? merge(pieces.map((piece) => piece.polygon))!
  outlines.set(pieces, outline)
  return outline
}

/** Several parts of a wall as one polygon. Null when there is no part. */
export function merge(parts: Polygon[]): Polygon | null {
  const joined = parts.length > 1 ? union(parts).sort((a, b) => area(b) - area(a)) : parts
  return joined[0] ?? null
}

/** The part of a piece that belongs to each layer. Null for a layer without thickness, or cut away. */
export function layersOf(piece: Piece, offsets: readonly number[]): (Polygon | null)[] {
  if (offsets.length === 2) return [piece.polygon]
  const inner = offsets.slice(1, -1).flatMap((offset) => layerLine(piece, offset) ?? [])
  const partAt = cutAlong(piece.polygon, inner)
  return offsets.slice(1).map((right, k) => {
    const left = offsets[k]!
    const sample = left === right ? undefined : sampleIn(piece, -piece.before, piece.strip.length + piece.after, (left + right) / 2)
    return sample ? partAt(sample.at) : null
  })
}

/** The line between two layers. It stops where it first leaves the piece. */
function layerLine(piece: Piece, offset: number): Line | null {
  const { strip, polygon, before, after } = piece
  const start = sampleIn(piece, -before, strip.length + after, offset)
  if (!start) return null
  const ring = ringOf(strip, offset, offset, before + MARGIN, after + MARGIN)
  const line = ring.slice(0, ring.length / 2)
  const next = strip.straight ? 1 : 1 + strip.stations.filter(({ distance }) => distance <= start.distance).length
  const back = untilEdge(polygon, [start.at, ...line.slice(0, next).reverse()])
  const forth = untilEdge(polygon, [start.at, ...line.slice(next)])
  return { points: [...back.reverse(), ...forth.slice(1)], closed: false }
}

/** How far each jamb of an opening goes along the path for every metre to the left of it. Zero when it is square to the wall. */
export type Lean = readonly [start: number, end: number]

/** The part of a piece between two distances along its strip, where the jambs cross the path. Null cuts nothing at that side. */
export function spanOf(piece: Piece, offsets: readonly number[], from: number | null, to: number | null, lean: Lean): Polygon | null {
  const { strip } = piece
  const left = offsets[0]!
  const right = offsets.at(-1)!
  const jambs = ([[from, lean[0]], [to, lean[1]]] as const).flatMap(([distance, slant]): Line[] => {
    if (distance === null) return []
    const [p, q] = [pointIn(strip, distance, left), pointIn(strip, distance, right)]
    const [x, y] = [(slant * (p[0] - q[0])) / (left - right), (slant * (p[1] - q[1])) / (left - right)]
    const [a, b]: [Point, Point] = [[p[0] + y * left, p[1] - x * left], [q[0] + y * right, q[1] - x * right]]
    const past = MARGIN / (left - right)
    const longer = (p: Point, q: Point): Point => [p[0] + (p[0] - q[0]) * past, p[1] + (p[1] - q[1]) * past]
    return [{ points: [longer(a, b), longer(b, a)], closed: false }]
  })
  const middle = (left + right) / 2
  const sample = sampleIn(piece, from === null ? 0 : from + lean[0] * middle, to === null ? strip.length : to + lean[1] * middle, middle)
  return sample ? cutAlong(piece.polygon, jambs)(sample.at) : null
}

/** A place in the piece between two distances along its strip, at an offset. */
function sampleIn({ strip, polygon }: Piece, from: number, to: number, offset: number): { at: Point; distance: number } | undefined {
  if (strip.straight) {
    const { normal } = strip.stations[0]!
    const inside = longestInside(polygon, pointIn(strip, 0, offset), [normal[1], -normal[0]], from, to)
    const distance = inside && (inside[0] + inside[1]) / 2
    return distance === undefined ? undefined : { at: pointIn(strip, distance, offset), distance }
  }
  for (const t of SAMPLES) {
    const distance = from + (to - from) * t
    const at = pointIn(strip, distance, offset)
    if (contains(polygon, at)) return { at, distance }
  }
  return undefined
}
