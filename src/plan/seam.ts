import type { Point } from '../core/types'
import type { End } from './strip'

/** How far a corner may stand from the end of the path, compared with the face it belongs to. */
const SHARP_LIMIT = 4
const OPEN_LIMIT = 1.5
/** Seams run a little past the faces, so that they always cut them. */
const OVERSHOOT = 0.01

const cross = (a: Point, b: Point) => a[0] * b[1] - a[1] * b[0]
const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1]
const minus = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]]
const move = (a: Point, by: Point, times: number): Point => [a[0] + by[0] * times, a[1] + by[1] * times]
const unit = (a: Point): Point => {
  const length = Math.hypot(a[0], a[1])
  return [a[0] / length, a[1] / length]
}

/** Whether two ends leave in the same direction: no seam can be between them. */
export const leaveTogether = (x: End, y: End): boolean => dot(x.direction, y.direction) > 0 && Math.abs(cross(x.direction, y.direction)) < 1e-6

/**
 * The lines that separate two walls whose ends meet: a mitre from corner to corner, that joins each layer to its
 * counterpart when the layers are equal. Very sharp corners are cut off, and walls of different thickness in line
 * with each other meet square. Null when the walls leave in the same direction.
 */
export function seamBetween(x: End, y: End): Point[][] | null {
  const turn = cross(x.direction, y.direction)
  const facing = dot(x.direction, y.direction)
  if (leaveTogether(x, y)) return null

  const centre: Point = [(x.at[0] + y.at[0]) / 2, (x.at[1] + y.at[1]) / 2]
  const apart = Math.hypot(...minus(x.at, y.at))
  // From the left face of x to its right face, which are the right and left faces of y.
  const xs = x.offsets
  const ys = [...y.offsets].reverse()
  const reach = 8 * (xs[0]! - xs.at(-1)! + ys.at(-1)! - ys[0]!)

  const corner = (ox: number, oy: number) => {
    const at = meet(x, ox, y, oy, centre, reach)
    const height = Math.max(Math.abs(ox), Math.abs(oy)) + apart
    const limit = (facing > 0 ? SHARP_LIMIT : OPEN_LIMIT) * height
    return { at, height, close: at !== null && Math.hypot(...minus(at, centre)) <= limit + 1e-6 }
  }
  const left = corner(xs[0]!, ys[0]!)
  const right = corner(xs.at(-1)!, ys.at(-1)!)

  if (facing <= 0) {
    if (left.close && right.close) return [mitre(left.at!, right.at!)]
    const along = unit(minus(x.direction, y.direction))
    const across: Point = [-along[1], along[0]]
    const faces = [xs[0]!, xs.at(-1)!].map((offset) => faceLine(x, offset))
    faces.push(...[ys[0]!, ys.at(-1)!].map((offset) => faceLine(y, offset)))
    return [lineAcross(centre, across, faces)]
  }

  const [inner, outer] = turn > 0 ? [left, right] : [right, left]
  if (inner.at && outer.close) return [turn > 0 ? mitre(inner.at, outer.at!) : mitre(outer.at!, inner.at)]
  const out = unit([-x.direction[0] - y.direction[0], -x.direction[1] - y.direction[1]])
  const base = inner.at ?? move(centre, out, -reach)
  const towards = outer.at ? unit(minus(outer.at, base)) : out
  const cutOff = SHARP_LIMIT * outer.height
  const tip = move(base, towards, (cutOff - dot(minus(base, centre), out)) / dot(towards, out))
  const across: Point = [-out[1], out[0]]
  const outerOffsets = turn > 0 ? [xs.at(-1)!, ys.at(-1)!] : [xs[0]!, ys[0]!]
  return [
    [move(base, towards, -OVERSHOOT), tip],
    lineAcross(tip, across, [faceLine(x, outerOffsets[0]!), faceLine(y, outerOffsets[1]!)]),
  ]

  /** Through every pair of layer boundaries when both walls have the same layers. */
  function mitre(first: Point, last: Point): Point[] {
    const same =
      xs.length === ys.length && xs.every((o, k) => Math.abs(xs[0]! - o - (ys[k]! - ys[0]!)) < 1e-6)
    const between = same ? xs.slice(1, -1).map((o, k) => meet(x, o, y, ys[k + 1]!, centre, reach)) : []
    const line = [first, ...between.filter((point) => point !== null), last]
    line.unshift(move(first, unit(minus(first, line[1]!)), OVERSHOOT))
    line.push(move(last, unit(minus(last, line.at(-2)!)), OVERSHOOT))
    return line
  }
}

interface FaceLine {
  at: Point
  direction: Point
}

function faceLine(end: End, offset: number): FaceLine {
  return { at: move(end.at, end.normal, offset), direction: end.direction }
}

/** A line through `base` that reaches all the given lines. */
function lineAcross(base: Point, direction: Point, faces: FaceLine[]): Point[] {
  const reached = faces.map((face) => cross(minus(face.at, base), face.direction) / cross(direction, face.direction))
  return [
    move(base, direction, Math.min(0, ...reached) - OVERSHOOT),
    move(base, direction, Math.max(0, ...reached) + OVERSHOOT),
  ]
}

/** Where a face of one wall meets a face of the other, extended beyond their ends if needed. */
function meet(x: End, ox: number, y: End, oy: number, centre: Point, reach: number): Point | null {
  const a = faceLine(x, ox)
  const b = faceLine(y, oy)
  const turn = cross(a.direction, b.direction)
  const inLine = Math.abs(turn) < 1e-6 && dot(a.direction, b.direction) < 0
  if (inLine) return Math.abs(cross(a.direction, minus(b.at, a.at))) < 1e-6 ? a.at : null
  if (x.straight && y.straight) return move(a.at, a.direction, cross(minus(b.at, a.at), b.direction) / turn)

  const lineOf = (end: End, offset: number, face: FaceLine) => {
    const line = end.lineAt(offset)
    const far = line.findIndex(([px, py]) => Math.hypot(px - centre[0], py - centre[1]) > reach)
    return [move(face.at, face.direction, -reach), ...(far > 0 ? line.slice(0, far + 1) : line)]
  }
  const first = lineOf(x, ox, a)
  const second = lineOf(y, oy, b)
  let best: Point | null = null
  let least = Infinity
  for (let i = 1; i < first.length; i++) {
    const p = first[i - 1]!
    const u = minus(first[i]!, p)
    for (let j = 1; j < second.length; j++) {
      const q = second[j - 1]!
      const v = minus(second[j]!, q)
      const across = cross(u, v)
      if (across === 0) continue
      const s = cross(minus(q, p), v) / across
      const t = cross(minus(q, p), u) / across
      if (s < -1e-9 || s > 1 + 1e-9 || t < -1e-9 || t > 1 + 1e-9) continue
      const at = move(p, u, s)
      const gap = Math.hypot(...minus(at, centre))
      if (gap >= least) continue
      least = gap
      best = at
    }
  }
  return best
}
