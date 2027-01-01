import type { Point } from '../core/types'

/** Points closer than this are the same point, in metres. */
export const SAME = 1e-6

/** Points numbered once, wherever they come from. */
export interface Net {
  points: Point[]
  id(point: Point): number
}

/** Side of the squares in which points are looked up: much more than SAME, much less than a side. */
const CELL = 1e-3
/** A small whole number for a square, which several squares far from each other may share. */
const cellOf = (x: number, y: number) => Math.imul(x, 73856093) ^ y

export function createNet(): Net {
  const points: Point[] = []
  const cells = new Map<number, number[]>()
  return {
    points,
    id(point) {
      const [left, right] = [Math.floor((point[0] - SAME) / CELL), Math.floor((point[0] + SAME) / CELL)]
      const [low, high] = [Math.floor((point[1] - SAME) / CELL), Math.floor((point[1] + SAME) / CELL)]
      for (let x = left; x <= right; x++) {
        for (let y = low; y <= high; y++) {
          const near = cells.get(cellOf(x, y))
          const same = near?.find((id) => distance(points[id]!, point) < SAME)
          if (same !== undefined) return same
        }
      }
      const id = points.push(point) - 1
      const cell = cellOf(Math.floor(point[0] / CELL), Math.floor(point[1] / CELL))
      const near = cells.get(cell)
      if (near) near.push(id)
      else cells.set(cell, [id])
      return id
    },
  }
}

/** Much faster than Math.hypot, which guards against numbers that no building has. */
export const distance = (a: Point, b: Point) => Math.sqrt((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2)
export const minus = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]]
export const moved = (a: Point, by: Point, times = 1): Point => [a[0] + by[0] * times, a[1] + by[1] * times]
export const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1]
export const cross = (a: Point, b: Point) => a[0] * b[1] - a[1] * b[0]
export const leftOf = ([x, y]: Point): Point => [-y, x]
export const unit = (a: Point, b: Point): Point => {
  const length = distance(a, b)
  return [(b[0] - a[0]) / length, (b[1] - a[1]) / length]
}

/** A straight piece of a line, from one numbered point to another, with what it surrounds on its left. */
export interface Piece {
  from: number
  to: number
}

/** One number for the way from one numbered point to another, of which there are less than 260 000 in a roof. Small numbers are much faster than texts. */
export const wayFrom = (from: number, to: number) => from * 2 ** 18 + to

/** Pairs of pieces that run over each other in opposite directions surround nothing any more. */
export function cancel<P extends Piece>(pieces: readonly P[]): { kept: P[]; met: P[] } {
  const waiting = new Map<number, P[]>()
  const met = new Set<P>()
  for (const piece of pieces) {
    const opposite = waiting.get(wayFrom(piece.to, piece.from))?.pop()
    if (opposite) {
      met.add(piece).add(opposite)
      continue
    }
    const key = wayFrom(piece.from, piece.to)
    const same = waiting.get(key)
    if (same) same.push(piece)
    else waiting.set(key, [piece])
  }
  return { kept: pieces.filter((piece) => !met.has(piece)), met: [...met] }
}

/** Joins pieces into loops. At a point where several meet, each loop follows what it surrounds. Pieces that close nothing are left out. */
export function trace<P extends Piece>(points: readonly Point[], pieces: readonly P[]): P[][] {
  const leaving = new Map<number, P[]>()
  for (const piece of pieces) {
    const same = leaving.get(piece.from)
    if (same) same.push(piece)
    else leaving.set(piece.from, [piece])
  }
  const loops: P[][] = []
  const done = new Set<P>()
  for (const first of pieces) {
    if (done.has(first)) continue
    const loop: P[] = []
    let last = first
    for (;;) {
      const ways = (leaving.get(last.to) ?? []).filter((way) => !done.has(way))
      if (ways.length === 0) break
      last = ways.length === 1 ? ways[0]! : nextAround(points, last, ways)
      done.add(last)
      loop.push(last)
      if (last === first) break
    }
    if (last === first) loops.push([first, ...loop.slice(0, -1)])
    else done.add(first)
  }
  return loops
}

/** What lies on the left of the piece that arrives is bounded by the first way out, turning clockwise from where it came. */
function nextAround<P extends Piece>(points: readonly Point[], arriving: P, ways: readonly P[]): P {
  const at = points[arriving.to]!
  const angle = (to: number) => Math.atan2(points[to]![1] - at[1], points[to]![0] - at[0])
  const back = angle(arriving.from)
  const turned = (way: P) => {
    const turn = (back - angle(way.to) + 4 * Math.PI) % (2 * Math.PI)
    return turn < 1e-9 ? 2 * Math.PI : turn
  }
  return ways.reduce((best, way) => (turned(way) < turned(best) ? way : best))
}

/** The pieces of a line between the points that lie on it. */
export function cutAt(points: readonly Point[], numbers: readonly number[], from: number, to: number): Piece[] {
  if (from === to) return []
  const [a, b] = [points[from]!, points[to]!]
  const length = distance(a, b)
  const [x, y] = unit(a, b)
  const on: Array<{ number: number; place: number }> = []
  for (const number of numbers) {
    const point = points[number]!
    const [across, up] = [point[0] - a[0], point[1] - a[1]]
    if (Math.abs(x * up - y * across) >= SAME || number === from || number === to) continue
    const place = across * x + up * y
    if (place > 0 && place < length) on.push({ number, place })
  }
  if (on.length === 0) return [{ from, to }]
  const stops = [from, ...on.sort((p, q) => p.place - q.place).map(({ number }) => number), to]
  return stops.slice(1).map((number, i) => ({ from: stops[i]!, to: number }))
}
