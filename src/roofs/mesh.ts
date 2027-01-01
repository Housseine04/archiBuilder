import { createNet, cutAt } from './net'
import type { Point } from '../core/types'

/**
 * The parts of a surface and how they touch. Every edge is a pair of halves that run in opposite directions, each with its part on the left.
 * Beside the outside, there is only one half.
 */
export interface Mesh {
  /** The halves that exist, by number. */
  halves(): number[]
  part(half: number): number
  next(half: number): number
  before(half: number): number
  /** The other half of the edge, or what ends the surface there. */
  beside(half: number): { half: number } | { limit: number }
  /** The halves that leave the point where one starts, anticlockwise. At the edge of the surface, the first one is that which runs along it. */
  around(half: number): number[]
  /** Takes an edge without length away, and what it was the last side of. */
  close(half: number): void
  /** Puts a point in an edge. Gives the half that starts there. */
  cut(half: number): number
  /** Lets the points where two halves of one part start become one point. */
  pinch(one: number, other: number): void
  /** New lines from a point, inside the part of each half that leaves it. `lines` go from the end of the part to its start. */
  open(lines: ReadonlyArray<readonly [Side, Side]>): number[]
  /** Joins the edges that only go on straight. */
  simplify(): void
}

/** A part beside a point, by the half that leaves the point there, or what ends the surface. */
export type Side = { half: number; order: number } | { limit: number }

export interface Facet {
  part: number
  loops: ReadonlyArray<readonly Point[]>
}

/** `touches`: whether a surface goes on from one part to another along an edge. `limitOf` names what ends it along an edge where it does not. */
export function createMesh(facets: readonly Facet[], touches: (one: number, other: number, from: Point, to: Point) => boolean, limitOf: (from: Point, to: Point) => number): Mesh {
  const parts: number[] = []
  const nexts: number[] = []
  const befores: number[] = []
  const twins: number[] = []
  const limits: number[] = []
  const gone: boolean[] = []

  const add = (part: number) => {
    nexts.push(-1)
    befores.push(-1)
    twins.push(-1)
    limits.push(-1)
    gone.push(false)
    return parts.push(part) - 1
  }
  const link = (one: number, other: number) => {
    nexts[one] = other
    befores[other] = one
  }
  const pair = (one: number, other: number) => {
    twins[one] = other
    twins[other] = one
  }
  const remove = (half: number) => {
    gone[half] = true
  }

  const net = createNet()
  const rings = facets.flatMap(({ part, loops }) => loops.map((loop) => ({ part, spots: loop.map((point) => net.id(point)) })))
  const spots = net.points.map((_, i) => i)
  const edges = new Map<string, { half: number; from: number; to: number }>()
  for (const { part, spots: ring } of rings) {
    const own = ring.flatMap((from, i) => cutAt(net.points, spots, from, ring[(i + 1) % ring.length]!)).map(({ from, to }) => {
      const half = add(part)
      edges.set(`${from} ${to}`, { half, from, to })
      return half
    })
    for (const [i, half] of own.entries()) link(half, own[(i + 1) % own.length]!)
  }
  for (const { half, from, to } of edges.values()) {
    const other = edges.get(`${to} ${from}`)?.half
    const [a, b] = [net.points[from]!, net.points[to]!]
    if (other !== undefined && touches(parts[half]!, parts[other]!, a, b)) twins[half] = other
    else limits[half] = limitOf(a, b)
  }

  const halves = () => parts.flatMap((_, half) => (gone[half] ? [] : [half]))
  const around = (half: number): number[] => {
    let first = half
    while (twins[first]! >= 0) {
      first = nexts[twins[first]!]!
      if (first === half) break
    }
    const own = [first]
    for (;;) {
      const other = twins[befores[own.at(-1)!]!]!
      if (other < 0 || other === first) return own
      own.push(other)
    }
  }

  /** Two edges between the same points become one. */
  const merge = (one: number, other: number) => {
    const [a, b] = [twins[one]!, twins[other]!]
    remove(one)
    remove(other)
    if (a === other) return
    if (a >= 0 && b >= 0) {
      pair(a, b)
      if (parts[a] === parts[b]) dissolve(a, b)
      return
    }
    const [left, limit] = a >= 0 ? [a, limits[other]!] : [b, limits[one]!]
    if (left < 0) return
    twins[left] = -1
    limits[left] = limit
  }
  /** An edge with the same part on both sides says nothing. */
  const dissolve = (one: number, other: number) => {
    const [a, b, c, d] = [befores[one]!, nexts[other]!, befores[other]!, nexts[one]!]
    if (a !== other) link(a, b)
    if (c !== one) link(c, d)
    remove(one)
    remove(other)
  }
  const shorten = (half: number) => {
    const [before, next] = [befores[half]!, nexts[half]!]
    remove(half)
    if (before === half) return
    link(before, next)
    if (nexts[next] === before && next !== before) merge(before, next)
    else if (next === before) remove(next)
  }

  for (const half of halves()) if (!gone[half] && twins[half]! >= 0 && parts[twins[half]!] === parts[half]) dissolve(half, twins[half]!)

  return {
    halves, around,
    part: (half) => parts[half]!,
    next: (half) => nexts[half]!,
    before: (half) => befores[half]!,
    beside: (half) => (twins[half]! >= 0 ? { half: twins[half]! } : { limit: limits[half]! }),
    close(half) {
      const other = twins[half]!
      shorten(half)
      if (other >= 0 && !gone[other]) shorten(other)
    },
    cut(half) {
      const rest = add(parts[half]!)
      const other = twins[half]!
      limits[rest] = limits[half]!
      link(rest, nexts[half]!)
      link(half, rest)
      if (other >= 0) {
        const start = add(parts[other]!)
        link(start, nexts[other]!)
        link(other, start)
        pair(half, start)
        pair(rest, other)
      }
      return rest
    },
    pinch(one, other) {
      const [a, b] = [befores[one]!, befores[other]!]
      link(a, other)
      link(b, one)
    },
    open(lines) {
      const made: number[] = []
      const inside = new Map<number, Array<{ own: number; order: number }>>()
      const start = (side: Side) => {
        if (!('half' in side)) return -1
        const own = add(parts[side.half]!)
        made.push(own)
        inside.set(side.half, [...(inside.get(side.half) ?? []), { own, order: side.order }])
        return own
      }
      for (const [one, other] of lines) {
        const [a, b] = [start(one), start(other)]
        if (a >= 0 && b >= 0) pair(a, b)
        else if ('limit' in other) limits[a] = other.limit
        else if ('limit' in one) limits[b] = one.limit
      }
      for (const [half, own] of inside) {
        const chain = [befores[half]!, ...own.sort((p, q) => p.order - q.order).map(({ own: line }) => line), half]
        for (const [i, line] of chain.slice(1).entries()) link(chain[i]!, line)
      }
      return made
    },
    simplify() {
      for (const half of halves()) {
        if (gone[half]) continue
        const [own, other, ...others] = around(half)
        if (own !== half || others.length > 0) continue
        const before = befores[half]!
        const isStraight = other === undefined ? twins[half]! < 0 && limits[half] === limits[before] : twins[half]! >= 0
        if (!isStraight || nexts[half] === before) continue
        link(before, nexts[half]!)
        remove(half)
        if (other === undefined) continue
        const opposite = befores[other]!
        link(opposite, nexts[other]!)
        remove(other)
        pair(before, opposite)
      }
    },
  }
}
