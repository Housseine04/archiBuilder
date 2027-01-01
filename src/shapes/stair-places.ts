import { cornersOf, flightsOf, goingOf } from '../core/stairs'
import type { Point, Project, Stair } from '../core/types'
import { heightOf, resolve } from '../core/values'
import { boxesMeet, boxOf, contains, type Polygon } from '../plan/polygon'
import { acrossFlight, landingOf, type Across } from './across'

/** Lengths and heights that differ by less than this are the same, in metres. */
const SAME = 1e-6
/** How far the line of the noses may be from a curve, in metres: much less than the steps, or it would go up and down beside them. */
const SMOOTH = 2e-4

/** A flight or a landing near a place. */
export interface StairPlace {
  /** Which one. */
  part: string
  /** Heights of the line of the noses, and of what one stands on: under the noses, the line of the inside corners of the steps. */
  nose: number
  foot: number
  /** How far outside of it the place is. */
  gap: number
}

/** A stair whose steps are known, as what goes along it meets it. */
export interface StairPlaces {
  from: number
  to: number
  riser: number
  /** What is as near as `within` to a place. Seen from a floor at `base`, the line of the noses starts one step before the first riser. */
  near(place: Point, base: number, within: number): StairPlace[]
  /** The lines across the stair where the line of the noses may change its slope. */
  lines: (readonly [Point, Point])[]
}

/** Null while the stair has no steps. */
export function placesOf(project: Project, stair: Stair): StairPlaces | null {
  const { path } = stair
  const [from, to, width, shared] = [heightOf(project, stair.from), heightOf(project, stair.to), resolve(project, stair.width), flightsOf(project, stair)]
  if (from === undefined || to === undefined || to - from < SAME || width === undefined || !shared || 'reason' in shared) return null

  const { flights } = shared
  const [half, corners] = [width / 2, cornersOf(path)]
  const riser = (to - from) / flights.reduce((sum, { risers }) => sum + risers, 0)
  const steps: { foot: number; going: number; length: number; across: Across }[] = []
  const landings: { polygon: Polygon; height: number }[] = []
  const lines: [Point, Point][] = []
  let low = from
  for (const [i, flight] of flights.entries()) {
    const next = flights[i + 1]
    if (flight.risers > 1) {
      // Where the steps themselves cannot follow the line, nothing follows them.
      const across = acrossFlight(path, half, flights, i) && acrossFlight(path, half, flights, i, SMOOTH)
      if (!across) return null
      const [going, length] = [goingOf(flight), flight.to - flight.from]
      steps.push({ foot: low, going, length, across })
      const turns = corners.map(({ at }) => at - flight.from).filter((at) => at > 0 && at < length)
      lines.push(before(across.at(0), going), ...[...Array.from({ length: flight.risers }, (_, k) => k * going), ...turns].map(across.at))
    }
    low += flight.risers * riser
    const height = low
    if (next) landings.push(...landingOf(path, half, flight, next).polygons.map((polygon) => ({ polygon, height })))
  }

  const boxes = new Map(landings.map(({ polygon }) => [polygon, boxOf(polygon.outer)]))
  return {
    from, to, riser, lines,
    near(place, base, within) {
      const over = steps.flatMap(({ foot, going, length, across }, i): StairPlace[] => {
        const reach = { before: foot > from || Math.abs(base - from) < SAME ? going : 0, after: i === steps.length - 1 ? within : 0, within }
        return across.find(place, reach).filter(({ distance }) => distance <= length + SAME).map(({ distance, gap }) => {
          const climbed = foot + (distance / going) * riser
          return { part: `flight ${i}`, nose: climbed + riser, foot: Math.max(foot, climbed), gap }
        })
      })
      const flat = landings.flatMap(({ polygon, height }, i): StairPlace[] => {
        if (!boxesMeet(boxes.get(polygon)!, boxOf([place]), within)) return []
        const gap = gapTo(polygon, place)
        return gap > within ? [] : [{ part: `landing ${i}`, nose: height, foot: height, gap }]
      })
      return [...over, ...flat]
    },
  }
}

/** A line across the stair, moved back from its first riser. */
function before([left, right]: readonly [Point, Point], by: number): [Point, Point] {
  const width = Math.hypot(left[0] - right[0], left[1] - right[1])
  const [dx, dy] = [((left[1] - right[1]) / width) * by, ((right[0] - left[0]) / width) * by]
  return [[left[0] - dx, left[1] - dy], [right[0] - dx, right[1] - dy]]
}

function gapTo(polygon: Polygon, [x, y]: Point): number {
  if (contains(polygon, [x, y])) return 0
  return Math.min(...polygon.outer.map(([ax, ay], i) => {
    const [bx, by] = polygon.outer[(i + 1) % polygon.outer.length]!
    const [dx, dy] = [bx - ax, by - ay]
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
    return Math.hypot(ax + dx * t - x, ay + dy * t - y)
  }))
}
