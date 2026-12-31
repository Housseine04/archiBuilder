import { arcSteps, segmentsOf, type Segment } from '../core/path'
import type { Path, Point } from '../core/types'
import type { Polygon } from '../plan'

const SAME = 1e-6
/** How far a corner may stand from the path, compared with the offset. */
const SHARPEST = 4

/** A place on a path. The point at an offset to the left is `at + offset × left`. */
export interface Station {
  at: Point
  left: Point
}

function placeOn({ from, to, length, arc }: Segment, distance: number): Station {
  const t = distance / length
  if (!arc) {
    const [dx, dy] = [to[0] - from[0], to[1] - from[1]]
    return { at: [from[0] + dx * t, from[1] + dy * t], left: [-dy / length, dx / length] }
  }
  const angle = arc.start + arc.sweep * t
  const [x, y] = [Math.cos(angle), Math.sin(angle)]
  const inwards = -Math.sign(arc.sweep)
  return { at: [arc.centre[0] + arc.radius * x, arc.centre[1] + arc.radius * y], left: [inwards * x, inwards * y] }
}

/** Where two parts of a path meet, the faces on each side meet too. */
function mitre(before: Point, after: Point): Point {
  const scale = Math.max(1 + before[0] * after[0] + before[1] * after[1], 2 / SHARPEST ** 2)
  return [(before[0] + after[0]) / scale, (before[1] + after[1]) / scale]
}

/** The places that describe a path between two distances: both ends, its corners, and short steps along its curves. */
export function stationsOf(path: Path, from: number, to: number): Station[] {
  const stations: Station[] = []
  let start = 0
  let before: Point | undefined
  for (const segment of segmentsOf(path, false)) {
    const { length, arc } = segment
    const [first, last] = [Math.max(from - start, 0), Math.min(to - start, length)]
    start += length
    if (last - first < SAME) continue
    const steps = arc ? arcSteps(arc.sweep, arc.radius) : 1
    const inside = Array.from({ length: steps - 1 }, (_, k) => (length * (k + 1)) / steps)
    const [head, ...rest] = [first, ...inside.filter((at) => at > first + SAME && at < last - SAME), last].map((at) => placeOn(segment, at))
    stations.pop()
    stations.push(before ? { at: head!.at, left: mitre(before, head!.left) } : head!, ...rest)
    before = rest.at(-1)!.left
  }
  return stations
}

const beside = ({ at, left }: Station, offset: number): Point => [at[0] + left[0] * offset, at[1] + left[1] * offset]

/** The band along a path between two distances and two offsets to its left. Null when it has no length. */
export function ribbon(path: Path, from: number, to: number, left: number, right: number): Polygon | null {
  const stations = stationsOf(path, from, to)
  if (stations.length < 2) return null
  return { outer: [...stations.map((one) => beside(one, right)), ...stations.map((one) => beside(one, left)).reverse()], holes: [] }
}
