import type { Point } from '../core/types'
import { contains, type Polygon } from '../plan/polygon'
import { ringsOf, type Box } from './paper'
import type { Mark, Spot } from './types'

/** Side of the squares in which the drawing is remembered, in millimetres of paper. */
const CELL = 1
/** White space kept around a text. */
const AIR = 1.2

/** What stops a text or a dimension, from what it may cross to what it may not. */
export const WEIGHT = { floor: 1, furniture: 1, opening: 4, stair: 4, text: 30, wall: 40 }

/** Remembers where the drawing already has lines, so that texts and dimensions go where they can be read. */
export interface Ground {
  add(marks: readonly Mark[], weight: number): void
  /** The weight of everything under a rectangle. */
  under(box: Box): number
  /** The weight of everything that a straight line crosses. */
  along(from: Spot, to: Spot): number
}

export function groundOf({ minX, minY, maxX, maxY }: Box): Ground {
  const [columns, rows] = [Math.ceil((maxX - minX) / CELL) + 1, Math.ceil((maxY - minY) / CELL) + 1]
  const weights = new Float32Array(columns * rows)
  const walk = (from: Spot, to: Spot, visit: (cell: number) => void) => {
    const steps = Math.max(1, Math.ceil((Math.hypot(to[0] - from[0], to[1] - from[1]) / CELL) * 1.5))
    let last = -1
    for (let i = 0; i <= steps; i++) {
      const column = Math.floor((from[0] + ((to[0] - from[0]) * i) / steps - minX) / CELL)
      const row = Math.floor((from[1] + ((to[1] - from[1]) * i) / steps - minY) / CELL)
      const cell = row * columns + column
      if (cell === last || column < 0 || row < 0 || column >= columns || row >= rows) continue
      visit(cell)
      last = cell
    }
  }
  const ground: Ground = {
    add(marks, weight) {
      const visit = (cell: number) => { weights[cell] = Math.max(weights[cell]!, weight) }
      for (const mark of marks) {
        for (const { points, closed } of ringsOf(mark)) {
          points.forEach((point, i) => {
            const next = points[i + 1] ?? (closed ? points[0] : undefined)
            if (next) walk(point, next, visit)
          })
        }
        if (mark.kind === 'text') ground.add([middleOf(mark)], weight)
      }
    },
    under(box) {
      let total = 0
      const [left, right] = [Math.max(0, Math.floor((box.minX - AIR - minX) / CELL)), Math.min(columns - 1, Math.floor((box.maxX + AIR - minX) / CELL))]
      const [bottom, top] = [Math.max(0, Math.floor((box.minY - AIR - minY) / CELL)), Math.min(rows - 1, Math.floor((box.maxY + AIR - minY) / CELL))]
      for (let row = bottom; row <= top; row++) for (let cell = row * columns + left; cell <= row * columns + right; cell++) total += weights[cell]!
      return total
    },
    along(from, to) {
      let total = 0
      walk(from, to, (cell) => { total += weights[cell]! })
      return total
    },
  }
  return ground
}

/** A line through the middle of a text, so that nothing passes between its edges. */
function middleOf(text: Extract<Mark, { kind: 'text' }>): Mark {
  const [a, b, c, d] = ringsOf(text)[0]!.points as [Spot, Spot, Spot, Spot]
  const middle = (p: Spot, q: Spot): Spot => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]
  return { kind: 'line', ink: 'text', points: [middle(a, d), middle(b, c)], closed: false }
}

/** The weight of everything that some marks cross. */
export const crossing = (marks: readonly Mark[], ground: Ground): number =>
  marks.flatMap((mark) => ringsOf(mark)).reduce((total, { points, closed }) => total + points.reduce((sum, point, i) => {
    const next = points[i + 1] ?? (closed ? points[0] : undefined)
    return next ? sum + ground.along(point, next) : sum
  }, 0), 0)

/** Whether a rectangle lies entirely in a shape. */
export function fits({ minX, minY, maxX, maxY }: Box, polygon: Polygon): boolean {
  const corners: Point[] = [[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY]]
  if (!corners.every((corner) => contains(polygon, corner))) return false
  // A corner of the shape inside the rectangle, or a side that cuts it, leaves a part of the rectangle outside.
  return ![polygon.outer, ...polygon.holes].some((ring) => ring.some((a, i) => {
    const b = ring[(i + 1) % ring.length]!
    return meets(a, b, minX, minY, maxX, maxY)
  }))
}

/** Whether a segment enters a rectangle. */
function meets(a: Point, b: Point, minX: number, minY: number, maxX: number, maxY: number): boolean {
  let [from, to] = [0, 1]
  for (const [start, step, low, high] of [[a[0], b[0] - a[0], minX, maxX], [a[1], b[1] - a[1], minY, maxY]] as const) {
    if (step === 0) {
      if (start <= low || start >= high) return false
      continue
    }
    const [t, u] = [(low - start) / step, (high - start) / step]
    from = Math.max(from, Math.min(t, u))
    to = Math.min(to, Math.max(t, u))
  }
  return from < to
}

/** The best of many places: the lightest one, then the one nearest to where it is wanted. Null when nothing is allowed. */
export function bestPlace(places: Iterable<Spot>, wanted: Spot, weightAt: (place: Spot) => number | null, pull: number): { place: Spot; weight: number } | null {
  let best: { place: Spot; weight: number } | null = null
  for (const place of places) {
    const distance = Math.hypot(place[0] - wanted[0], place[1] - wanted[1]) * pull
    if (best && distance >= best.weight) continue
    const weight = weightAt(place)
    if (weight !== null && (!best || weight + distance < best.weight)) best = { place, weight: weight + distance }
  }
  return best
}

/** Regular places in a rectangle. */
export function* placesIn({ minX, minY, maxX, maxY }: Box, step: number): Generator<Spot> {
  for (let x = minX; x <= maxX; x += step) for (let y = minY; y <= maxY; y += step) yield [x, y]
}
