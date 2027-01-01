import type { Point } from '../../core/types'
import type { Surface, Terrain } from '../../ground/types'
import { partsOf } from '../../draw/region'
import type { Polygon } from '../../plan/polygon'
import { CONTOURS, SAME } from './limits'

/** A line of the land where the height is the same everywhere. */
export interface Contour {
  height: number
  points: Point[]
  /** One line in a few is drawn stronger, and carries its height. */
  isStrong: boolean
}

/** Steeper than this, in metres for one metre, it is a step between two flat areas. Their own lines already show it. */
const STEP = 20

/**
 * The contour lines of the land between the given heights, at whole steps that keep them easy to read. Beyond the last given height
 * nothing was measured: there are none there, and none under the building.
 */
export function contoursOf({ surface, outline }: Terrain, built: readonly Polygon[]): Contour[] {
  const triangles = surface.triangles.slice(0, surface.given)
  const heights = triangles.flatMap((corners) => corners.map((corner) => surface.points[corner]![2]))
  const [low, high] = [Math.min(...heights), Math.max(...heights)]
  const step = CONTOURS.steps.find((one) => (high - low) / one <= CONTOURS.most)
  if (triangles.length === 0 || step === undefined) return []
  const contours: Contour[] = []
  for (let i = Math.ceil(low / step - SAME); i * step <= high + SAME; i++) {
    for (const line of joined(crossings(surface, triangles, i * step))) {
      for (const inside of partsOf(line, [outline], 'inside')) {
        for (const points of built.length > 0 ? partsOf(inside, built, 'outside') : [inside]) contours.push({ height: i * step, points, isStrong: i % CONTOURS.strong === 0 })
      }
    }
  }
  return contours
}

type Segment = readonly [Point, Point]

/** Where a level plane cuts the triangles. A hair higher, it never runs along an edge. */
function crossings({ points }: Surface, triangles: Surface['triangles'], height: number): Segment[] {
  const level = height + SAME
  return triangles.flatMap((corners): Segment[] => {
    const met = corners.flatMap((corner, i): Point[] => {
      const [[ax, ay, az], [bx, by, bz]] = [points[corner]!, points[corners[(i + 1) % 3]!]!]
      if (az < level === bz < level) return []
      const part = (level - az) / (bz - az)
      return [[ax + (bx - ax) * part, ay + (by - ay) * part]]
    })
    return met.length === 2 && !isStep(corners.map((corner) => points[corner]!)) ? [[met[0]!, met[1]!]] : []
  })
}

function isStep(places: ReadonlyArray<readonly [number, number, number]>): boolean {
  const [[ax, ay, az], [bx, by, bz], [cx, cy, cz]] = places as [[number, number, number], [number, number, number], [number, number, number]]
  const size = Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax))
  return Math.hypot((bz - az) * (cy - ay) - (cz - az) * (by - ay), (bz - az) * (cx - ax) - (cz - az) * (bx - ax)) > STEP * size
}

const keyOf = ([x, y]: Point) => `${Math.round(x * 1e5)} ${Math.round(y * 1e5)}`

/** Segments put end to end. */
function joined(segments: readonly Segment[]): Point[][] {
  const ends = new Map<string, number[]>()
  segments.forEach((segment, i) => segment.forEach((at) => ends.set(keyOf(at), [...(ends.get(keyOf(at)) ?? []), i])))
  const used = new Set<number>()
  /** Goes on from an end until nothing follows. */
  const follow = (line: Point[]) => {
    for (;;) {
      const key = keyOf(line.at(-1)!)
      const next = ends.get(key)!.find((i) => !used.has(i))
      if (next === undefined) return line
      used.add(next)
      const [a, b] = segments[next]!
      line.push(keyOf(a) === key ? b : a)
    }
  }
  return segments.flatMap(([a, b], i) => {
    if (used.has(i)) return []
    used.add(i)
    return [follow(follow([a, b]).reverse())]
  })
}
