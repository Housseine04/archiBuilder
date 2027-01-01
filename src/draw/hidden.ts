import type { Point } from '../core/types'
import type { Body, Edge, Front } from './faces'

/** In metres. Two lines closer than this in the picture are the same line. */
export const SAME = 2e-5
/** The corners of one volume are exact. The outline of a rounded wall can be this close to the face beside it, which does not hide it. */
const EXACT = 1e-9
/** Something hides an edge only from this far in front of it. */
const DEPTH = 1e-4
/** Side of the squares of the picture in which faces are looked up, and how many of them there can be: they grow with a picture that would have more. */
const CELL = { least: 0.2, most: 100_000 }

type End = Edge['a']

/** The faces of a picture, ready to answer what is in front of what. */
export interface Picture {
  /** The parts of an edge that nothing hides. */
  visible(edge: Edge): [Point, Point][]
  /** The face in front at a place, or null when nothing is there. */
  frontAt(place: Point): { front: Front; depth: number } | null
  /** Volumes that an edge of another volume went through while edges were looked at. */
  pierced: ReadonlyMap<Body, ReadonlySet<Body>>
}

/** Nothing nearer than `from` is there: a section takes away what is in front of its plane. */
export function pictureOf(all: readonly Front[], from = -Infinity): Picture {
  const fronts = all.filter(({ far }) => far >= from).sort((a, b) => a.near - b.near)
  const sides = fronts.map(sidesOf)
  const grid = gridOf(fronts)
  const cells: number[][] = Array.from({ length: grid.columns * grid.rows }, () => [])
  /** The depth behind which nothing can be seen in a cell. */
  const closed = new Float64Array(cells.length).fill(Infinity)

  fronts.forEach((front, i) => {
    const { near, du, dv, d } = front
    grid.cellsIn(front, (cell, u, v) => {
      if (near > closed[cell]!) return
      let covers = near >= from
      for (const [nu, nv, c] of sides[i]!) {
        const start = nu * u + nv * v + c
        const [across, up] = [nu * grid.side, nv * grid.side]
        if (start + Math.max(0, across) + Math.max(0, up) < -SAME) return
        if (start + Math.min(0, across) + Math.min(0, up) < 0) covers = false
      }
      cells[cell]!.push(i)
      if (covers) closed[cell] = Math.min(closed[cell]!, du * u + dv * v + d + Math.max(0, du * grid.side) + Math.max(0, dv * grid.side) + DEPTH)
    })
  })

  const pierced = new Map<Body, Set<Body>>()
  const seen = new Uint32Array(fronts.length)
  let turn = 0

  return {
    pierced,
    visible(edge) {
      const ends = beyond(edge, from)
      if (!ends) return []
      const [a, b] = ends
      const length = Math.hypot(b[0] - a[0], b[1] - a[1])
      if (length < SAME) return []
      const crossed = grid.cellsAlong(a, b)
      const [near, far] = [Math.min(a[2], b[2]), Math.max(a[2], b[2])]
      if (crossed.every((cell) => closed[cell]! < near)) return []

      turn++
      const hidden: [number, number][] = []
      for (const cell of crossed) {
        for (const i of cells[cell]!) {
          // The faces of a cell are kept from near to far.
          if (fronts[i]!.near >= far) break
          if (seen[i] === turn) continue
          seen[i] = turn
          const part = hiddenPart(a, b, length, fronts[i]!, sides[i]!, from, fronts[i]!.body === edge.body ? EXACT : SAME)
          if (!part) continue
          if (part.start <= 0 && part.end >= 1) return []
          hidden.push([part.start, part.end])
          if (!part.isPierced) continue
          const { body } = fronts[i]!
          pierced.set(body, (pierced.get(body) ?? new Set()).add(edge.body))
        }
      }
      return rest(hidden, SAME / length).map(([start, end]) => [along(a, b, start), along(a, b, end)])
    },
    frontAt([u, v]) {
      const cell = grid.cellAt(u, v)
      let best: { front: Front; depth: number } | null = null
      for (const i of cell === undefined ? [] : cells[cell]!) {
        const front = fronts[i]!
        if (best && front.near > best.depth) break
        const depth = front.du * u + front.dv * v + front.d
        if (depth < from - DEPTH || (best && depth >= best.depth)) continue
        if (sides[i]!.every(([nu, nv, c]) => nu * u + nv * v + c >= -1e-9)) best = { front, depth }
      }
      return best
    },
  }
}

const along = (a: End, b: End, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]

/** What is left between 0 and 1. */
function rest(taken: [number, number][], shortest: number): [number, number][] {
  const left: [number, number][] = []
  let start = 0
  for (const [from, to] of [...taken.sort((a, b) => a[0] - b[0]), [1, 1] as const]) {
    if (from - start > shortest) left.push([start, from])
    start = Math.max(start, to)
  }
  return left
}

/** A side of a triangle in the picture: `u * [0] + v * [1] + [2]` is the distance to it, positive inside. */
type Side = readonly [nu: number, nv: number, c: number]

function sidesOf({ u, v }: Front): Side[] {
  return [0, 1, 2].map((i): Side => {
    const j = (i + 1) % 3
    const [x, y] = [u[j]! - u[i]!, v[j]! - v[i]!]
    const length = Math.hypot(x, y) || 1
    return [-y / length, x / length, (y * u[i]! - x * v[i]!) / length]
  })
}

/** The part of an edge that is behind the plane of a section. */
function beyond({ a, b }: Edge, from: number): [End, End] | null {
  if (a[2] >= from && b[2] >= from) return [a, b]
  if (a[2] < from && b[2] < from) return null
  const t = (from - a[2]) / (b[2] - a[2])
  const middle: End = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, from]
  return a[2] < from ? [middle, b] : [a, middle]
}

/** Between 0 and 1 along an edge, where a face is in front of it. An edge can stand out of the face by `near` and still be behind it. */
function hiddenPart(a: End, b: End, length: number, { du, dv, d }: Front, sides: readonly Side[], from: number, near: number): { start: number; end: number; isPierced: boolean } | null {
  let [start, end] = [0, 1]
  for (const [nu, nv, c] of sides) {
    const [p, q] = [nu * a[0] + nv * a[1] + c, nu * b[0] + nv * b[1] + c]
    if (Math.min(p, q) >= -near) continue
    if (Math.max(p, q) <= near) return null
    if (p < q) start = Math.max(start, p / (p - q))
    else end = Math.min(end, p / (p - q))
  }
  if ((end - start) * length <= SAME) return null

  const faceAt = (t: number) => du * (a[0] + (b[0] - a[0]) * t) + dv * (a[1] + (b[1] - a[1]) * t) + d
  if (from > -Infinity) {
    const [p, q] = [faceAt(start) - from, faceAt(end) - from]
    if (Math.max(p, q) < -DEPTH) return null
    const stop = start + ((end - start) * p) / (p - q)
    if (p < -DEPTH) start = stop
    else if (q < -DEPTH) end = stop
  }
  const gap = (t: number) => a[2] + (b[2] - a[2]) * t - faceAt(t)
  const [p, q] = [gap(start), gap(end)]
  const close = DEPTH + (Math.abs(du) + Math.abs(dv)) * SAME
  if (Math.max(p, q) <= close) return null
  if (Math.min(p, q) >= -close) return { start, end, isPierced: false }
  const stop = start + ((end - start) * p) / (p - q)
  return p < q ? { start: stop, end, isPierced: true } : { start, end: stop, isPierced: true }
}

/** Where two faces that pass through each other meet. Null when they do not. */
export function meetingOf(one: Front, two: Front): Edge | null {
  if (one.near > two.far || two.near > one.far) return null
  for (const axis of ['u', 'v'] as const) {
    const [[a, b, c], [d, e, f]] = [one[axis], two[axis]]
    if (Math.max(a, b, c) <= Math.min(d, e, f) || Math.max(d, e, f) <= Math.min(a, b, c)) return null
  }
  const [nu, nv, c] = [one.du - two.du, one.dv - two.dv, one.d - two.d]
  const size = Math.hypot(nu, nv)
  if (size < 1e-6) return null
  const [u, v] = [(-nu * c) / (size * size), (-nv * c) / (size * size)]
  const [x, y] = [-nv / size, nu / size]
  let [start, end] = [-Infinity, Infinity]
  for (const [su, sv, sc] of [...sidesOf(one), ...sidesOf(two)]) {
    const [distance, step] = [su * u + sv * v + sc, su * x + sv * y]
    if (Math.abs(step) < 1e-12) {
      if (distance < 0) return null
    } else if (step > 0) start = Math.max(start, -distance / step)
    else end = Math.min(end, -distance / step)
  }
  if (!(end - start > SAME)) return null
  const at = (t: number): End => [u + x * t, v + y * t, one.du * (u + x * t) + one.dv * (v + y * t) + one.d]
  return { body: two.body, a: at(start), b: at(end) }
}

interface Grid {
  /** Of a cell. */
  side: number
  columns: number
  rows: number
  /** The cells around a face, each with its lower left corner. */
  cellsIn(front: Front, visit: (cell: number, u: number, v: number) => void): void
  cellsAlong(a: End, b: End): number[]
  cellAt(u: number, v: number): number | undefined
}

function gridOf(fronts: readonly Front[]): Grid {
  let [minU, minV, maxU, maxV] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const { u, v } of fronts) {
    minU = Math.min(minU, ...u)
    maxU = Math.max(maxU, ...u)
    minV = Math.min(minV, ...v)
    maxV = Math.max(maxV, ...v)
  }
  const side = fronts.length === 0 ? CELL.least : Math.max(CELL.least, Math.sqrt(((maxU - minU) * (maxV - minV)) / CELL.most))
  const [columns, rows] = fronts.length === 0 ? [0, 0] : [Math.floor((maxU - minU) / side) + 1, Math.floor((maxV - minV) / side) + 1]
  const within = (value: number, count: number) => Math.min(count - 1, Math.max(0, value))
  const column = (u: number) => within(Math.floor((u - minU) / side), columns)
  const row = (v: number) => within(Math.floor((v - minV) / side), rows)
  return {
    side, columns, rows,
    cellsIn({ u, v }, visit) {
      const [left, right] = [column(Math.min(...u)), column(Math.max(...u))]
      const [low, high] = [row(Math.min(...v)), row(Math.max(...v))]
      for (let y = low; y <= high; y++) for (let x = left; x <= right; x++) visit(y * columns + x, minU + x * side, minV + y * side)
    },
    cellsAlong([au, av], [bu, bv]) {
      if (columns === 0) return []
      const found: number[] = []
      const [first, last] = au <= bu ? [column(au - SAME), column(bu + SAME)] : [column(bu - SAME), column(au + SAME)]
      for (let x = first; x <= last; x++) {
        // The heights of the edge in this column.
        const [u0, u1] = [minU + x * side, minU + (x + 1) * side]
        const clip = (u: number) => (bu === au ? 0 : Math.min(1, Math.max(0, (u - au) / (bu - au))))
        const [p, q] = bu === au ? [av, bv] : [av + (bv - av) * clip(u0), av + (bv - av) * clip(u1)]
        for (let y = row(Math.min(p, q) - SAME); y <= row(Math.max(p, q) + SAME); y++) found.push(y * columns + x)
      }
      return found
    },
    cellAt: (u, v) => (u < minU || u > maxU || v < minV || v > maxV ? undefined : row(v) * columns + column(u)),
  }
}
