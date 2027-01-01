import type { Point } from '../core/types'
import { contains, signedArea, type Polygon } from '../plan/polygon'
import { cancel, createNet, cutAt, dot, minus, moved, SAME, trace, type Piece } from './net'

/** Loops with what they surround on their left, as polygons: each outer loop with the holes that it contains. */
export function polygonsOf(loops: readonly Point[][]): Polygon[] {
  const outers = loops.filter((loop) => signedArea(loop) > 0).map((outer): Polygon => ({ outer, holes: [] }))
  for (const hole of loops) {
    if (signedArea(hole) > 0) continue
    const around = outers.filter(({ outer }) => holds(outer, hole))
    around.sort((a, b) => signedArea(a.outer) - signedArea(b.outer))[0]?.holes.push(hole)
  }
  return outers
}

/** A hole may touch the loop around it at some of its points. */
const holds = (outer: Point[], hole: readonly Point[]) =>
  hole.every((point) => contains({ outer, holes: [] }, point, SAME)) && hole.some((point, i) => {
    const next = hole[(i + 1) % hole.length]!
    return contains({ outer, holes: [] }, [(point[0] + next[0]) / 2, (point[1] + next[1]) / 2], SAME)
  })

/** The part of what loops surround that is inwards of a line: on the side to which `inwards` points from `at`. */
export function kept(loops: readonly Point[][], at: Point, inwards: Point): Point[][] {
  const net = createNet()
  const depth = (point: Point) => {
    const own = dot(minus(point, at), inwards)
    return Math.abs(own) < SAME ? 0 : own
  }
  const depths = loops.map((loop) => loop.map(depth))
  if (depths.every((own) => own.every((one) => one >= 0))) return loops.map((loop) => [...loop])
  if (depths.every((own) => own.every((one) => one <= 0))) return []
  const pieces: Piece[] = []
  for (const [k, loop] of loops.entries()) {
    for (const [i, a] of loop.entries()) {
      const b = loop[(i + 1) % loop.length]!
      const [p, q] = [depths[k]![i]!, depths[k]![(i + 1) % loop.length]!]
      if (p <= 0 && q <= 0) continue
      const middle = p * q < 0 ? moved(a, minus(b, a), p / (p - q)) : null
      pieces.push({ from: net.id(p < 0 ? middle! : a), to: net.id(q < 0 ? middle! : b) })
    }
  }
  // Along the line, what is kept is on the left. It is open between two points where more pieces arrive than leave, and back.
  const along: Point = [inwards[1], -inwards[0]]
  const balance = new Map<number, number>()
  for (const { from, to } of pieces) {
    balance.set(from, (balance.get(from) ?? 0) - 1)
    balance.set(to, (balance.get(to) ?? 0) + 1)
  }
  const open = [...balance].filter(([, count]) => count !== 0).sort(([a], [b]) => dot(net.points[a]!, along) - dot(net.points[b]!, along))
  let count = 0
  for (const [i, [spot, own]] of open.entries()) {
    count += own
    for (let k = 0; k < count; k++) pieces.push({ from: spot, to: open[i + 1]![0] })
  }
  return trace(net.points, cancel(pieces).kept).map((loop) => loop.map(({ from }) => net.points[from]!))
}

/** The part of some loops inside a convex shape, given by points and the direction that is inwards of the line through each. */
export const within = (loops: readonly Point[][], limits: ReadonlyArray<{ at: Point; inwards: Point }>): Point[][] =>
  limits.reduce((rest: Point[][], { at, inwards }) => (rest.length === 0 ? rest : kept(rest, at, inwards)), loops.map((loop) => [...loop]))

/** Several shapes that touch as one. A corner of one of them may be in the middle of an edge of another. */
export function merged(shapes: ReadonlyArray<readonly Point[][]>): Point[][] {
  const net = createNet()
  const edges = shapes.flat().flatMap((loop) => loop.map((point, i): Piece => ({ from: net.id(point), to: net.id(loop[(i + 1) % loop.length]!) })))
  const spots = net.points.map((_, i) => i)
  const { kept: around } = cancel(shapes.length < 2 ? edges : edges.flatMap(({ from, to }) => cutAt(net.points, spots, from, to)))
  return trace(net.points, around).map((loop) => loop.map(({ from }) => net.points[from]!))
}
