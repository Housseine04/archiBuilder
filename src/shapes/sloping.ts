import type { Path, Point } from '../core/types'
import { partsOf, type Run } from './following'
import { stationsOf } from './ribbon'
import type { Volume } from './types'

/** An edge of a band, above the line of the noses or above what the railing stands on. */
export interface Edge {
  on: 'nose' | 'foot'
  plus: number
}

const SAME = 1e-6

/** A band along the middle of a path between two distances, with edges that go up and down: a closed volume for each of its parts without a break. */
export function sloping(path: Path, runs: readonly Run[], [from, to]: readonly [number, number], width: number, bottom: Edge, top: Edge): Volume[] {
  const parts = partsOf(path)
  const corners = stationsOf(path, 0, Infinity)
  /** A place on the path, with the way to its left. */
  const place = (distance: number): { at: Point; left: Point } => {
    const corner = corners.find((one) => Math.abs(one.distance - distance) < SAME)
    if (corner) return corner
    const { from: [x, y], to: [u, v], start, length } = parts.findLast((part) => part.start <= distance)!
    const long = Math.hypot(u - x, v - y)
    const t = (distance - start) / length
    return { at: [x + (u - x) * t, y + (v - y) * t], left: [(y - v) / long, (u - x) / long] }
  }

  return runs.flatMap((run) => {
    const [first, last] = [Math.max(from, run[0]!.at), Math.min(to, run.at(-1)!.at)]
    if (last - first < SAME) return []
    const between = [...run, ...corners.map(({ distance }) => ({ at: distance }))].map(({ at }) => at).filter((at) => at > first + SAME && at < last - SAME)
    const stops = [first, ...between.sort((a, b) => a - b).filter((at, i, all) => i === 0 || at - all[i - 1]! > SAME), last]
    const height = ({ on, plus }: Edge, at: number) => {
      const next = Math.max(1, run.findIndex((knot) => knot.at >= at - SAME))
      const [a, b] = [run[next - 1]!, run[next]!]
      return a[on] + ((b[on] - a[on]) * (at - a.at)) / (b.at - a.at) + plus
    }
    const ends = stops.map((stop) => ({ ...place(stop), low: height(bottom, stop), high: height(top, stop) }))
    return ends.some(({ low, high }) => high - low < SAME) ? [] : [tube(ends, width / 2)]
  })
}

/** Four corners at each place, joined to those of the next one. */
function tube(ends: readonly { at: Point; left: Point; low: number; high: number }[], half: number): Volume {
  const positions = ends.flatMap(({ at: [x, y], left: [dx, dy], low, high }) => {
    const [left, right] = [[x + dx * half, y + dy * half], [x - dx * half, y - dy * half]] as const
    return [...left, low, ...right, low, ...right, high, ...left, high]
  })
  const face = (a: number, b: number, c: number, d: number) => [a, b, c, a, c, d]
  const end = 4 * (ends.length - 1)
  const indices = [
    ...face(0, 1, 2, 3),
    ...ends.slice(1).flatMap((_, i) => [0, 1, 2, 3].flatMap((corner) => {
      const next = (corner + 1) % 4
      return face(4 * i + next, 4 * i + corner, 4 * i + 4 + corner, 4 * i + 4 + next)
    })),
    ...face(end + 1, end, end + 3, end + 2),
  ]
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices) }
}
