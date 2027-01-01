import { flatten, segmentsOf } from '../core/path'
import type { Point } from '../core/types'
import { contains, type Polygon } from '../plan/polygon'
import { ARC_GAP, STEP } from './constants'
import { turnOf } from './triangles'
import type { LandMark, Place } from './types'

/** A straight part of a line with its heights. A given point is one without length. */
export interface Edge {
  a: Place
  b: Place
  mark: LandMark
}

export interface Flat {
  mark: LandMark
  height: number
  /** Its parts, just inside its edges. */
  areas: Polygon[]
}

/** Compares the heights that two marks give to one place. */
export type Compare = (mark: LandMark, a: number, b: number, other: LandMark) => void

/** A line with its heights, where no flat area covers it. Where one does, both must agree. */
export function outsideFlats(mark: LandMark & { kind: 'line' }, flats: readonly Flat[], from: number, to: number, isSame: Compare): Edge[] {
  const points = flatten(mark.path, false, ARC_GAP)
  const length = segmentsOf({ points }, false).reduce((sum, segment) => sum + segment.length, 0)
  let walked = 0
  return points.slice(1).flatMap((end, i): Edge[] => {
    const start = points[i]!
    const size = Math.hypot(end[0] - start[0], end[1] - start[1])
    const before = walked
    walked += size
    const at = (part: number): Place =>
      [start[0] + (end[0] - start[0]) * part, start[1] + (end[1] - start[1]) * part, from + ((to - from) * (before + size * part)) / length]
    const stops = [0, 1, ...flats.flatMap(({ areas }) => areas.flatMap(({ outer, holes }) => [outer, ...holes].flatMap((ring) => crossingsOf(start, end, ring))))]
      .sort((p, q) => p - q)
    return stops.slice(1).flatMap((stop, k): Edge[] => {
      if ((stop - stops[k]!) * size < 1e-7) return []
      const [a, b, [x, y]] = [at(stops[k]!), at(stop), at((stops[k]! + stop) / 2)]
      const flat = flats.find(({ areas }) => areas.some((area) => contains(area, [x, y])))
      if (!flat) return [{ a, b, mark }]
      for (const [, , height] of [a, b]) isSame(mark, height, flat.height, flat.mark)
      return []
    })
  })
}

/** Where a straight line crosses a ring, from 0 to 1. */
const crossingsOf = (from: Point, to: Point, ring: readonly Point[]): number[] => ring.flatMap((a, i) => {
  const b = ring[(i + 1) % ring.length]!
  const [p, q] = [turnOf(a, b, from), turnOf(a, b, to)]
  return p > 0 !== q > 0 && turnOf(from, to, a) > 0 !== turnOf(from, to, b) > 0 ? [p / (p - q)] : []
})

/** Lines and points, with each line cut where it meets another one or a point. There, all must agree. */
export function cutWhereTheyMeet(edges: readonly Edge[], isSame: Compare): Edge[] {
  const boxes = edges.map(({ a, b }, i) => ({ i, left: Math.min(a[0], b[0]), right: Math.max(a[0], b[0]), low: Math.min(a[1], b[1]), high: Math.max(a[1], b[1]) }))
    .sort((one, other) => one.left - other.left)
  const stops = edges.map((): Place[] => [])
  boxes.forEach((box, k) => {
    for (let j = k + 1; j < boxes.length && boxes[j]!.left <= box.right + STEP; j++) {
      const near = boxes[j]!
      if (near.low > box.high + STEP || near.high < box.low - STEP) continue
      const [first, second] = [Math.min(box.i, near.i), Math.max(box.i, near.i)]
      const [one, other] = [edges[first]!, edges[second]!]
      for (const at of sharedBy(one, other)) {
        isSame(one.mark, heightAlong(one, at), heightAlong(other, at), other.mark)
        stops[first]!.push([...at, heightAlong(one, at)])
        stops[second]!.push([...at, heightAlong(other, at)])
      }
    }
  })
  return edges.flatMap(({ a, b, mark }, i) => {
    const away = (at: Place) => Math.hypot(at[0] - a[0], at[1] - a[1])
    const all = [a, ...stops[i]!.sort((p, q) => away(p) - away(q)), b]
    return all.slice(1).map((end, k): Edge => ({ a: all[k]!, b: end, mark }))
  })
}

/** The places that two lines have in common: the ends of one that lie on the other, and where they cross. */
function sharedBy(one: Edge, other: Edge): Point[] {
  const [a, b, c, d] = [one.a, one.b, other.a, other.b].map(flatOf) as [Point, Point, Point, Point]
  const ends = [...[a, b].filter((end) => gapTo(end, c, d) < STEP / 2), ...[c, d].filter((end) => gapTo(end, a, b) < STEP / 2)]
  const [p, q] = [turnOf(c, d, a), turnOf(c, d, b)]
  if (p > 0 === q > 0 || turnOf(a, b, c) > 0 === turnOf(a, b, d) > 0) return ends
  const crossing: Point = [a[0] + ((b[0] - a[0]) * p) / (p - q), a[1] + ((b[1] - a[1]) * p) / (p - q)]
  return ends.some(([x, y]) => Math.hypot(x - crossing[0], y - crossing[1]) < STEP / 2) ? ends : [...ends, crossing]
}

export const flatOf = ([x, y]: Place): Point => [x, y]

function heightAlong({ a, b }: Edge, at: Point): number {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1])
  return length === 0 ? a[2] : a[2] + (b[2] - a[2]) * Math.min(1, Math.hypot(at[0] - a[0], at[1] - a[1]) / length)
}

export function gapTo([x, y]: Point, [ax, ay]: Point, [bx, by]: Point): number {
  const [dx, dy] = [bx - ax, by - ay]
  const part = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(x - ax - dx * part, y - ay - dy * part)
}
