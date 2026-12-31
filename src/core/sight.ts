import { memo } from './memo'
import type { Screen, Solid } from './solids'
import type { ElevationView, Id, Point } from './types'

/** Something of unknown size, such as a library item: it can be anywhere between the walls around its place, up to the floor above it. */
export interface Placed {
  at: Point
  low: number
  high: number
}

/** The opaque faces of one element. */
export interface Curtain {
  id: Id
  screens: readonly Screen[]
}

/** Strips narrower than this are not worth a drawing: they come from rounding. */
const SLIVER = 0.001
/** Size of the cells of a view in which faces are looked up. */
const CELL = 3
/** A face over more cells than this comes from a typing error. It hides nothing and is always seen, which only costs a redraw. */
const MOST_CELLS = 100_000

/** A face as a view sees it: `u` goes across the view, `v` away from the viewer. */
interface Seen {
  id: Id
  u0: number
  u1: number
  v0: number
  v1: number
  low: number
  high: number
}

/** A part of a view: across, and upwards. */
interface Panel {
  from: number
  to: number
  low: number
  high: number
}

type Sight = (id: Id, body: Solid | Placed) => boolean

const views = memo<ElevationView, Sight>()

/**
 * Whether an element can be seen by someone who looks at a façade from far away. An element is left out only when what stands
 * in front of it certainly hides it: one left out by mistake would leave an old drawing on screen, one too many only costs a redraw.
 */
export function sightOf(elevation: ElevationView, curtains: readonly Curtain[]): Sight {
  return views(elevation, curtains, () => {
    const seenBefore = new WeakMap<Solid | Placed, boolean>()
    const look = lookingTowards(elevation.towards, curtains)
    return (id, body) => {
      const known = seenBefore.get(body)
      if (known !== undefined) return known
      const isSeen = look(id, body)
      seenBefore.set(body, isSeen)
      return isSeen
    }
  })
}

function lookingTowards(degrees: number, curtains: readonly Curtain[]): Sight {
  const angle = (degrees * Math.PI) / 180
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  const seen = (id: Id, [ax, ay]: Point, [bx, by]: Point, low: number, high: number): Seen => {
    const [ua, ub, va, vb] = [ay * cos - ax * sin, by * cos - bx * sin, ax * cos + ay * sin, bx * cos + by * sin]
    return ua <= ub ? { id, u0: ua, u1: ub, v0: va, v1: vb, low, high } : { id, u0: ub, u1: ua, v0: vb, v1: va, low, high }
  }
  /** The faces that hide something, in each cell of the view. */
  const cells = new Map<string, Seen[]>()
  /** Whether something holds for the part of a face in every cell. A strip that comes from rounding is left out. */
  const everywhere = ({ u0, u1, low, high }: Seen, holds: (cell: string, part: Panel) => boolean) => {
    if (((u1 - u0) / CELL + 1) * ((high - low) / CELL + 1) > MOST_CELLS) return false
    for (let i = Math.floor(u0 / CELL); i * CELL < u1; i++) {
      const [from, to] = [Math.max(u0, i * CELL), Math.min(u1, (i + 1) * CELL)]
      if (to - from < SLIVER) continue
      for (let j = Math.floor(low / CELL); j * CELL < high; j++) {
        const part = { from, to, low: Math.max(low, j * CELL), high: Math.min(high, (j + 1) * CELL) }
        if (part.high - part.low >= SLIVER && !holds(`${i} ${j}`, part)) return false
      }
    }
    return true
  }
  const isHidden = (face: Seen) => everywhere(face, (cell, part) => isCovered(face, part, cells.get(cell) ?? []))
  const all = curtains.flatMap(({ id, screens }) => screens.map(({ from, to, low, high }) => ({
    ...seen(id, from, to, low, high),
    // A face is turned towards the viewer when it runs from left to right with its outside on the left.
    isFacing: from[1] * cos - from[0] * sin < to[1] * cos - to[0] * sin,
  })))
  // From the nearest to the furthest. A face hidden by nearer ones hides nothing more than they do.
  const facing = all.filter(({ isFacing, u0, u1 }) => isFacing && u1 - u0 >= SLIVER)
  for (const face of facing.sort((a, b) => a.v0 + a.v1 - b.v0 - b.v1)) {
    if (isHidden(face)) continue
    everywhere(face, (cell) => {
      const faces = cells.get(cell)
      if (faces) faces.push(face)
      else cells.set(cell, [face])
      return true
    })
  }

  const levels = new Map<string, Seen[]>()
  /** The faces that a thing of unknown size cannot pass. */
  const barriersFor = ({ low, high }: Placed) => {
    const key = `${low} ${high}`
    const found = levels.get(key) ?? all.filter((face) => face.low <= low + SLIVER && face.high >= high - SLIVER)
    levels.set(key, found)
    return found
  }

  return (id, body) => {
    if ('at' in body) {
      if (body.high === Infinity || body.low === -Infinity) return true
      const { u0: u, v0: v } = seen(id, body.at, body.at, body.low, body.high)
      let [left, right] = [-Infinity, Infinity]
      for (const { u0, u1, v0, v1 } of barriersFor(body)) {
        if (v0 > v === v1 > v) continue
        const at = u0 + ((u1 - u0) * (v - v0)) / (v1 - v0)
        if (at <= u) left = Math.max(left, at)
        else right = Math.min(right, at)
      }
      return left === -Infinity || right === Infinity || !isHidden({ id, u0: left, u1: right, v0: v, v1: v, low: body.low, high: body.high })
    }
    if (body.faces.length === 0 || body.low === -Infinity || body.high === Infinity) return true
    const faces = body.faces.map(([from, to]) => seen(id, from, to, body.low, body.high))
    const [left, right] = [Math.min(...faces.map(({ u0 }) => u0)), Math.max(...faces.map(({ u1 }) => u1))]
    if (right - left >= 2 * SLIVER) return !faces.every(isHidden)
    // Seen end on, something thin still draws a line.
    const [u, v] = [(left + right) / 2, Math.min(...faces.map(({ v0, v1 }) => Math.min(v0, v1)))]
    return !isHidden({ id, u0: u - SLIVER, u1: u + SLIVER, v0: v, v1: v, low: body.low, high: body.high })
  }
}

const depthAt = ({ u0, u1, v0, v1 }: Seen, u: number) => (u1 === u0 ? Math.min(v0, v1) : v0 + ((v1 - v0) * (u - u0)) / (u1 - u0))

/** Whether other faces hide a part of a face. */
function isCovered(face: Seen, { from, to, low, high }: Panel, others: Seen[]): boolean {
  const front: Seen[] = []
  const places = [from, to]
  for (const other of others) {
    if (other.id === face.id || other.u1 <= from || other.u0 >= to || other.high <= low || other.low >= high) continue
    const [start, end] = [Math.max(from, other.u0), Math.min(to, other.u1)]
    const [a, b] = [depthAt(face, start) - depthAt(other, start), depthAt(face, end) - depthAt(other, end)]
    if (a <= 0 && b <= 0) continue
    if (a > SLIVER && b > SLIVER && start === from && end === to && other.low <= low && other.high >= high) return true
    front.push(other)
    if (start > from) places.push(start)
    if (end < to) places.push(end)
    if (a * b < 0) places.push(start + ((end - start) * a) / (a - b))
  }
  if (front.length === 0) return false
  places.sort((a, b) => a - b)
  front.sort((a, b) => a.low - b.low)
  for (let i = 1; i < places.length; i++) {
    if (places[i]! - places[i - 1]! < SLIVER) continue
    const u = (places[i]! + places[i - 1]!) / 2
    const depth = depthAt(face, u) - 1e-6
    let height = low
    for (const other of front) {
      if (other.u0 < u && other.u1 > u && other.low <= height + SLIVER && depthAt(other, u) < depth) height = Math.max(height, other.high)
    }
    if (height < high - SLIVER) return false
  }
  return true
}
