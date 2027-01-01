import type { Point } from '../core/types'
import { partsOf } from '../draw/region'
import type { Polygon } from '../plan/polygon'
import { STEP } from './constants'
import { heightOn } from './plane'
import { landAlong, type Stretch } from './surface'
import type { Cut, GroundLine, Plane, Terrain } from './types'

/** Distances along a line closer than this are one, in metres. */
const SAME = 1e-6

/** Where a line in plan goes through an upright prism, with the height of its bottom at both ends. */
export interface Crossed<T> {
  of: T
  from: readonly [distance: number, height: number]
  to: readonly [distance: number, height: number]
}

export function crossedBy<T extends { polygon: Polygon; bottom: Plane }>(all: readonly T[], from: Point, to: Point): Crossed<T>[] {
  return all.flatMap((one) => partsOf([from, to], [one.polygon], 'inside').map((part): Crossed<T> => {
    const end = (at: Point) => [Math.hypot(at[0] - from[0], at[1] - from[1]), heightOn(one.bottom, at)] as const
    return { of: one, from: end(part[0]!), to: end(part.at(-1)!) }
  }))
}

interface Slope {
  from: readonly [number, number]
  to: readonly [number, number]
}

export const levelAt = ({ from: [a, za], to: [b, zb] }: Slope, distance: number) => za + ((zb - za) * (distance - a)) / (b - a)

/** A part of what one sees from above along a line. `built` is the building, or the ground under it. */
export interface Top {
  kind: GroundLine['kind'] | 'built'
  from: Point
  to: Point
}

/** What one meets at one place from the sky down: the last cut that takes the ground away, or the land when there is none. */
export function lowestAt<T extends { cut: Cut; low: number }>(land: number, here: readonly T[]): { last: T | undefined; isBuilt: boolean } {
  let last: T | undefined
  let isBuilt = false
  for (let height = land; ;) {
    const next = here.find(({ cut, low }) => low < height - SAME && cut.high > height - SAME)
    if (!next) {
      // A floor laid on the ground covers it too.
      return { last, isBuilt: isBuilt || here.some(({ cut, low }) => cut.by === 'building' && cut.high > height + SAME && low < height + SAME) }
    }
    last = next
    height = next.low
    // What stands in the ground or above it is not ground, whatever is dug under it.
    isBuilt ||= next.cut.by !== 'dig'
  }
}

/** The top of the ground along a straight line in plan: distances from its start, and heights. */
export function topAlong(terrain: Terrain, from: Point, to: Point): { top: Top[]; land: Stretch[]; cuts: Crossed<Cut>[] } {
  const land = landAlong(terrain.surface, from, to)
  const cuts = crossedBy(terrain.cuts, from, to)
  const highs = cuts.filter(({ of }) => of.high !== Infinity).map(({ of: { high }, from, to }): Slope => ({ from: [from[0], high], to: [to[0], high] }))
  const slopes: Slope[] = [...land, ...cuts, ...highs]
  const stops = slopes.flatMap(({ from, to }) => [from[0], to[0]])
  slopes.forEach((one, i) => slopes.slice(i + 1).forEach((other) => {
    const [start, end] = [Math.max(one.from[0], other.from[0]), Math.min(one.to[0], other.to[0])]
    if (end - start < SAME) return
    const [a, b] = [levelAt(one, start) - levelAt(other, start), levelAt(one, end) - levelAt(other, end)]
    if (a * b < 0) stops.push(start + ((end - start) * a) / (a - b))
  }))
  const length = Math.hypot(to[0] - from[0], to[1] - from[1])
  const sorted = [...new Set(stops)].filter((at) => at >= 0 && at <= length).sort((a, b) => a - b).filter((at, i, all) => i === 0 || at - all[i - 1]! > SAME)

  const top: Top[] = []
  for (let i = 1; i < sorted.length; i++) {
    const [start, end] = [sorted[i - 1]!, sorted[i]!]
    const middle = (start + end) / 2
    const around = <T extends Slope>(all: readonly T[]) => all.filter((one) => one.from[0] < middle && one.to[0] > middle)
    const [own] = around(land)
    if (!own) continue
    const here = around(cuts)
    const { last, isBuilt } = lowestAt(levelAt(own, middle), here.map((crossed) => ({ crossed, cut: crossed.of, low: levelAt(crossed, middle) })))
    // A flat area stops half a step inside its outline.
    const isGiven = own.isGiven || own.to[0] - own.from[0] < 2 * STEP
    const kind = isBuilt ? 'built' : last ? 'dug' : isGiven ? 'given' : 'extended'
    const line = last?.crossed ?? own
    top.push({ kind, from: [start, levelAt(line, start)], to: [end, levelAt(line, end)] })
  }
  return { top, land, cuts }
}

/** Joins the parts of the ground into lines, with the upright steps between them. What is built is left out. */
export function linesOf(top: readonly Top[]): GroundLine[] {
  const lines: GroundLine[] = []
  let before: Top | undefined
  for (const part of top) {
    if (part.kind !== 'built') {
      const isNext = before !== undefined && before.kind !== 'built' && part.from[0] - before.to[0] < 2 * SAME
      const last = lines.at(-1)
      const step: Point[] = isNext && Math.abs(before!.to[1] - part.from[1]) > SAME ? [part.from] : []
      if (isNext && last!.kind === part.kind) last!.points.push(...step, part.to)
      // The step beside a dig is a side of the dig.
      else if (isNext && step.length > 0 && last!.kind === 'dug') {
        last!.points.push(part.from)
        lines.push({ kind: part.kind, points: [part.from, part.to] })
      } else lines.push({ kind: part.kind, points: [isNext && step.length > 0 ? before!.to : part.from, ...step, part.to] })
    }
    before = part
  }
  return lines.map(({ kind, points }) => ({ kind, points: straightened(points) }))
}

/** Without the points that lie on the straight line between their neighbours. */
export const straightened = (points: readonly Point[]): Point[] => points.reduce<Point[]>((kept, at, i) => {
  const [before, after] = [kept.at(-1), points[i + 1]]
  if (!before || !after) return [...kept, at]
  const aside = Math.abs((after[0] - before[0]) * (at[1] - before[1]) - (after[1] - before[1]) * (at[0] - before[0]))
  return aside > SAME * Math.hypot(after[0] - before[0], after[1] - before[1]) ? [...kept, at] : kept
}, [])
