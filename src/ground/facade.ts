import type { Point } from '../core/types'
import { across, viewTowards, type View } from '../draw/faces'
import { partsOf } from '../draw/region'
import type { Polygon } from '../plan/polygon'
import { BESIDE, STEP } from './constants'
import { heightOn } from './plane'
import { lowOf } from './section'
import { levelled, outlined, SAME, type Band, type Slope } from './strips'
import { landAlong } from './surface'
import { linesOf, topAlong, type Top } from './top'
import type { Cut, GroundFacade, Terrain } from './types'

/** A part of a wall or a floor that comes out of the ground, as the façade sees it. */
interface Foot {
  from: number
  to: number
  /** How far it is from the viewer at both ends. */
  near: readonly [number, number]
}

/**
 * The ground against the façade that one sees in a direction, in degrees from +x. Each place shows the ground at the foot of the
 * first part of the building that stands there. Null when nothing stands in the ground.
 */
export function groundFacade(terrain: Terrain, towards: number): GroundFacade | null {
  const view = viewTowards(towards)
  const depth = ([x, y]: Point) => x * view.ahead[0] + y * view.ahead[1]
  const feet = terrain.cuts.flatMap((cut) => (cut.by === 'building' ? feetOf(terrain, cut, view, depth) : []))
  if (feet.length === 0) return null

  const ends = terrain.outline.outer.map(across(view))
  const [left, right] = [Math.min(...ends), Math.max(...ends)]
  // What is thinner than a step is not looked at by itself.
  const stops = [left, right, ...feet.flatMap(({ from, to }) => [from, to]), ...crossings(feet)].sort((a, b) => a - b)
    .reduce<number[]>((kept, at) => (kept.length > 0 && at - kept.at(-1)! < 2 * STEP ? kept : [...kept, at]), [])
  const depthAt = ({ from, to, near: [a, b] }: Foot, at: number) => a + ((b - a) * (at - from)) / (to - from)
  const parts = stops.slice(1).map((to, i) => {
    const from = stops[i]!
    const middle = (from + to) / 2
    const first = feet.filter((foot) => foot.from < middle && foot.to > middle).sort((a, b) => depthAt(a, middle) - depthAt(b, middle))[0]
    return { from, to, near: first && ([depthAt(first, from), depthAt(first, to)] as const) }
  })
  // A wall may stand on another part of the building, which is not the ground in front of it.
  const open: Terrain = { ...terrain, cuts: terrain.cuts.filter(({ by }) => by !== 'building') }
  // Beside the building and between its parts, the ground is seen at the depth of the nearest one.
  let before = parts.find(({ near }) => near)!.near![0]
  const top = parts.flatMap(({ from, to, near }): Top[] => {
    const [a, b] = near ?? [before, before]
    before = b
    const place = (u: number, far: number): Point => [u * view.right[0] + (far - BESIDE) * view.ahead[0], u * view.right[1] + (far - BESIDE) * view.ahead[1]]
    const [start, end] = [place(from, a), place(to, b)]
    const scale = (to - from) / Math.hypot(end[0] - start[0], end[1] - start[1])
    const placed = ([distance, height]: Point): Point => [from + distance * scale, height]
    return topAlong(open, start, end).top.map((part) => ({ kind: part.kind === 'built' ? 'given' : part.kind, from: placed(part.from), to: placed(part.to) }))
  })

  const low = lowOf(terrain)
  const line = top.flatMap(({ from, to }, i) => (i > 0 && Math.abs(from[1] - top[i - 1]!.to[1]) < SAME ? [to] : [from, to]))
  const sky = Math.max(...line.map(([, z]) => z)) + 1
  const [start, end] = [line[0]!, line.at(-1)!]
  const over: Polygon = { outer: [...line, [end[0], sky], [start[0], sky]], holes: [] }
  const blocks = terrain.cuts.flatMap(({ by, polygon, bottom: plane, high }): Band[] => {
    // The air over the steps of a stair begins on a slope: its lowest place stands for it.
    const bottom = Math.min(...polygon.outer.map((at) => heightOn(plane, at)))
    if (by === 'dig' || high === Infinity || bottom >= sky) return []
    const sides = polygon.outer.map(across(view))
    const own: Slope = { from: [Math.min(...sides), bottom], to: [Math.max(...sides), bottom] }
    return [{ low: own, high: levelled(own, Math.min(high, sky)) }]
  })
  const above = top.filter(({ from, to }) => to[0] - from[0] > SAME).map((part): Band => ({ low: part, high: levelled(part, sky) }))
  return {
    top: linesOf(top),
    earth: { outer: [[start[0], low], [end[0], low], ...line.toReversed()], holes: [] },
    buried: outlined(blocks, above).flatMap(({ outer, holes }) => [outer, ...holes]).flatMap((ring) => joined(partsOf([...ring, ring[0]!], [over], 'outside'))),
  }
}

/** The parts of a closed line. One that goes through its first point is whole again. */
function joined(parts: Point[][]): Point[][] {
  const [first, last] = [parts[0], parts.at(-1)]
  if (!first || !last || first === last || Math.hypot(first[0]![0] - last.at(-1)![0], first[0]![1] - last.at(-1)![1]) > SAME) return parts
  return [[...last, ...first.slice(1)], ...parts.slice(1, -1)]
}

/** The sides of a part of the building where the land reaches it: neither over its top nor under its bottom. */
function feetOf({ surface }: Terrain, { polygon, bottom: [, , low], high }: Cut, view: View, depth: (at: Point) => number): Foot[] {
  return polygon.outer.flatMap((from, i): Foot[] => {
    const to = polygon.outer[(i + 1) % polygon.outer.length]!
    const [a, b] = [across(view)(from), across(view)(to)]
    // The outside is on the right of a side: it is seen when it runs from left to right.
    if (b - a < SAME) return []
    const length = Math.hypot(to[0] - from[0], to[1] - from[1])
    const at = (distance: number) => ({ u: a + ((b - a) * distance) / length, near: depth(from) + ((depth(to) - depth(from)) * distance) / length })
    return landAlong(surface, from, to).flatMap(({ from: [start, za], to: [end, zb] }) => {
      const span = between([za, zb], low, high)
      if (!span) return []
      const [p, q] = span.map((part) => at(start + (end - start) * part)) as [ReturnType<typeof at>, ReturnType<typeof at>]
      return q.u - p.u > SAME ? [{ from: p.u, to: q.u, near: [p.near, q.near] as const }] : []
    })
  })
}

/** The part of an even slope that lies between two heights, from 0 to 1. */
function between([a, b]: readonly [number, number], low: number, high: number): [number, number] | null {
  const [bottom, top] = [low - SAME, high + SAME]
  if (Math.abs(b - a) < SAME) return a >= bottom && a <= top ? [0, 1] : null
  const [p, q] = [(bottom - a) / (b - a), (top - a) / (b - a)]
  const [from, to] = [Math.max(0, Math.min(p, q)), Math.min(1, Math.max(p, q))]
  return to > from ? [from, to] : null
}

/** Where a part that is in front goes behind another one. */
const crossings = (feet: readonly Foot[]): number[] => feet.flatMap((one, i) => feet.slice(i + 1).flatMap((other) => {
  const [from, to] = [Math.max(one.from, other.from), Math.min(one.to, other.to)]
  if (to - from < SAME) return []
  const gap = (at: number) => one.near[0] + ((one.near[1] - one.near[0]) * (at - one.from)) / (one.to - one.from) - other.near[0] - ((other.near[1] - other.near[0]) * (at - other.from)) / (other.to - other.from)
  const [a, b] = [gap(from), gap(to)]
  return a * b < 0 ? [from + ((to - from) * a) / (a - b)] : []
}))
