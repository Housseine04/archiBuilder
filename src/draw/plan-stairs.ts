import { cornersOf, flightsOf, placeAfter, type Flights } from '../core/stairs'
import type { Path, Point, Project, Stair } from '../core/types'
import { resolve } from '../core/values'
import { flatten, pathLength, pointAt, type Polygon } from '../plan'
import { stationsOf } from '../shapes/ribbon'
import { edgesOutside } from './cut-marks'
import { line } from './paper'
import { heightAbove } from './project'
import { partsOf } from './region'
import type { Ink, Mark, Spot } from './types'

type ToPaper = (points: readonly Point[]) => Spot[]
type Across = readonly [left: Point, right: Point]

/** Sizes on paper, in millimetres. */
const ARROW = { length: 2.2, width: 1.3, start: 0.7 }
/** The tooth stands beside the arrow, and is smaller in a narrow stair. */
const BREAK = { beyond: 1.6, tooth: 1.4, aside: 1 / 4, largest: 1 / 8 }
/** A riser nearer than this to a break line would make it look double. */
const DOUBLE = 0.8

/** In metres: an arrow does not turn for less. */
const SHORTEST_WAY = 0.4
/** In metres: a place this near a corner is on it. */
const ON_CORNER = 1e-6

/** The steps of a stair seen from above. */
interface Steps {
  stair: Stair
  /** Distance along the path of each riser. */
  risers: number[]
  length: number
  flights: Flights
  /** The line across the stair at a distance along its path. Lines turn around the inner corner. */
  across(at: number): Across
  /** The sides of the stair between two distances, both upwards. */
  sides(from: number, to: number): { left: Point[]; right: Point[] }
  /** The place that it takes there. */
  part(from: number, to: number): Polygon
}

/** Null while a size of the stair is unknown, or when its landings leave no room for its steps. */
export function stepsOf(project: Project, stair: Stair): Steps | null {
  const width = resolve(project, stair.width)
  const length = pathLength(stair.path)
  const shared = flightsOf(project, stair)
  if (width === undefined || length === 0 || !shared || 'reason' in shared) return null
  const { flights } = shared
  const landings = flights.slice(1).map(({ from }, i): [number, number] => [flights[i]!.to, from])
  const isOnLanding = ({ at }: Turn) => landings.some(([from, to]) => at > from && at < to)
  const turns = [...landingCorners(stair.path, width / 2).filter(isOnLanding), ...turnsOf(stair.path, width / 2).filter((turn) => !isOnLanding(turn))]
  const across = (at: number): Across => {
    const { at: [x, y], direction: [dx, dy] } = pointAt(stair.path, at)
    const turn = turns.find((one) => Math.abs(at - one.at) < one.reach - 1e-9)
    const straight: Across = [[x - (dy * width) / 2, y + (dx * width) / 2], [x + (dy * width) / 2, y - (dx * width) / 2]]
    if (!turn) return straight
    const outer = rayTo(turn.inner, [x, y], turn.outer)
    return turn.isLeft ? [turn.inner, outer] : [outer, turn.inner]
  }
  const risers = flights.flatMap(({ from, to, risers }) => Array.from({ length: risers }, (_, i) => (risers === 1 ? to : from + ((to - from) * i) / (risers - 1))))
  const stops = [
    ...risers, ...turns.flatMap(({ at, reach }) => (reach === ON_CORNER ? [at] : [at - reach, at, at + reach])),
    ...(stair.path.bulges ? stationsOf(stair.path, 0, length).map(({ distance }) => distance) : []),
  ]
  const sides = (from: number, to: number) => {
    const lines = [from, ...stops.filter((at) => at > from && at < to).sort((a, b) => a - b), to].map(across)
    return { left: lines.map(([left]) => left), right: lines.map(([, right]) => right) }
  }
  return {
    stair, risers, length, flights: shared, across, sides,
    part(from, to) {
      const { left, right } = sides(from, to)
      return { outer: withoutRepeats([...right, ...left.reverse()]), holes: [] }
    },
  }
}

interface Turn {
  /** Distance of the corner along the path, and how far before and after it the steps turn. */
  at: number
  reach: number
  inner: Point
  /** The outer edge around the corner. */
  outer: Point[]
  isLeft: boolean
}

function turnsOf(path: Path, half: number): Turn[] {
  const points = flatten(path, false)
  let at = 0
  return points.slice(1, -1).flatMap((corner, i): Turn[] => {
    const [before, after] = [points[i]!, points[i + 2]!]
    const [a, b] = [unit(before, corner), unit(corner, after)]
    at += Math.hypot(corner[0] - before[0], corner[1] - before[1])
    // Curves are followed by short segments that hardly turn: their steps stay square to the path.
    return a[0] * b[0] + a[1] * b[1] > 0.9 ? [] : [turnAt(at, corner, a, b, half)]
  })
}

function turnAt(at: number, corner: Point, a: Point, b: Point, half: number): Turn {
  const sine = a[0] * b[1] - a[1] * b[0]
  const reach = (half * Math.abs(sine)) / (1 + a[0] * b[0] + a[1] * b[1])
  const side = Math.sign(sine)
  const offset = (along: Point, by: number, across: number): Point => [corner[0] + along[0] * by - along[1] * across, corner[1] + along[1] * by + along[0] * across]
  const far = reach + 2 * half
  return {
    at, reach, isLeft: side > 0, inner: offset(a, -reach, side * half),
    outer: [offset(a, -far, -side * half), offset(a, reach, -side * half), offset(b, far, -side * half)],
  }
}

/** On a landing nothing turns: only the line through its corner is not square to the path. */
const landingCorners = (path: Path, half: number): Turn[] => cornersOf(path).map(({ at }) => {
  const [before, after] = [pointAt(path, at - ON_CORNER), pointAt(path, at + ON_CORNER)]
  return { ...turnAt(at, pointAt(path, at).at, before.direction, after.direction, half), reach: ON_CORNER }
})

function unit(from: Point, to: Point): Point {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1])
  return [(to[0] - from[0]) / length, (to[1] - from[1]) / length]
}

/** Where the line from a corner through a point meets the outer edge. */
function rayTo(from: Point, through: Point, edge: Point[]): Point {
  const [dx, dy] = [through[0] - from[0], through[1] - from[1]]
  for (let i = 1; i < edge.length; i++) {
    const [a, b] = [edge[i - 1]!, edge[i]!]
    const [ex, ey] = [b[0] - a[0], b[1] - a[1]]
    const cross = dx * ey - dy * ex
    const s = ((a[0] - from[0]) * dy - (a[1] - from[1]) * dx) / cross
    const t = ((a[0] - from[0]) * ey - (a[1] - from[1]) * ex) / cross
    if (t > 0 && s >= -1e-9 && s <= 1 + 1e-9) return [from[0] + dx * t, from[1] + dy * t]
  }
  return through
}

const withoutRepeats = (points: Point[]): Point[] =>
  points.filter(([x, y], i) => {
    const [px, py] = points.at(i - 1)!
    return Math.hypot(x - px, y - py) > 1e-9
  })

/** Where a stair is cut, when it starts at a height above the floor. One that starts higher than the cut is cut above its own start. */
export const planeFor = (from: number, cut: number): number => (from < cut ? cut : from + cut)

export interface StairMarks {
  marks: Mark[]
  /** The stairs that arrive, and the parts of those that leave up to where they are cut. */
  lower: Polygon[]
  front: Polygon[]
}

/**
 * The stairs seen from one storey: those that leave it are cut, and those that arrive from below are seen behind the cut.
 * `cut` is the height of the cut above the floor, and `walls` what it goes through, on paper.
 */
export function stairMarks(project: Project, leaving: readonly Stair[], arriving: readonly Stair[], level: string, cut: number, walls: readonly Polygon[], onPaper: ToPaper): StairMarks {
  const marks: Mark[] = []
  const lower = arriving.flatMap((stair) => stepsOf(project, stair) ?? [])
  const lowerParts = lower.map((steps) => steps.part(0, steps.length))
  const front: Polygon[] = []
  const breaks: Across[] = []

  for (const steps of leaving.flatMap((stair) => stepsOf(project, stair) ?? [])) {
    const { stair, risers, length, flights } = steps
    const [from, to] = [heightAbove(project, stair.from, level), heightAbove(project, stair.to, level)]
    // Without its heights, the steps are known but not the place where they are cut.
    const reached = from === undefined || to === undefined ? undefined : placeAfter(flights, ((planeFor(from, cut) - from) / (to - from)) * risers.length)
    if (reached === undefined || reached >= length) {
      marks.push(...flight(steps, 0, length, [], breaks, onPaper, reached === undefined ? 'incomplete' : 'edge'))
      continue
    }
    front.push(steps.part(0, reached))
    breaks.push(steps.across(reached))
    marks.push(...flight(steps, 0, reached, [], breaks, onPaper, 'edge'), ...breakLine(steps.across(reached), walls, onPaper))
    marks.push(...flight(steps, reached, length, lowerParts, breaks, onPaper, 'above').filter((mark) => mark.ink === 'above'))
  }
  lower.forEach((steps) => marks.push(...flight(steps, 0, steps.length, front, breaks, onPaper, 'edge')))
  return { marks, lower: lowerParts, front }
}

/** The risers, sides and arrow between two distances, less what others hide. */
function flight({ risers, across, part, sides, stair, length }: Steps, from: number, to: number, hiddenBy: Polygon[], breaks: readonly Across[], onPaper: ToPaper, ink: Ink): Mark[] {
  const isBreak = (at: number) => breaks.some((one) => {
    const [ends, limits] = [onPaper(across(at)), onPaper(one)]
    return ends.every(([x, y], i) => Math.hypot(x - limits[i]![0], y - limits[i]![1]) < DOUBLE)
  })
  const treads = risers.filter((at) => at >= from - 1e-9 && at <= to + 1e-9 && !isBreak(at))
  const clipped = (points: Point[], of: Ink) => partsOf(points, hiddenBy, 'outside').map((visible) => line(of, onPaper(visible)))
  const corners = cornersBetween(stair.path, from, to)
  // Just after a corner, the arrow would have no length: it then ends at the corner.
  const last = corners.at(-1)
  const stops = [from, ...corners, ...(last !== undefined && to < length && to - last < SHORTEST_WAY ? [] : [to])]
  const way = partsOf(stops.map((at) => pointAt(stair.path, at).at), hiddenBy, 'outside')
  const arrival = way.at(-1)
  const { left, right } = sides(from, to)
  return [
    ...treads.flatMap((at) => clipped([...across(at)], ink === 'edge' ? 'far-edge' : ink)),
    // The break line stands for the end where the stair is cut.
    ...(to < length ? clipped([...left.reverse(), ...right], ink) : from > 0 ? clipped([...right, ...left.reverse()], ink) : edgesOutside(ink, [part(from, to)], hiddenBy, onPaper)),
    ...way.map((points) => line('far-edge', onPaper(points))),
    ...(from === 0 && hiddenBy.length === 0 ? [start(onPaper([pointAt(stair.path, 0).at])[0]!)] : []),
    ...(arrival && (to === length || from === 0) ? [head(onPaper(arrival))] : []),
  ]
}

function cornersBetween(path: Path, from: number, to: number): number[] {
  const points = flatten(path, false)
  let at = 0
  return points.slice(1).flatMap((point, i) => {
    at += Math.hypot(point[0] - points[i]![0], point[1] - points[i]![1])
    return at > from && at < to ? [at] : []
  })
}

const start = (centre: Spot): Mark => ({ kind: 'arc', ink: 'edge', centre, radius: ARROW.start, from: 0, to: 360 })

function head(way: Spot[]): Mark {
  const tip = way.at(-1)!
  const [dx, dy] = unit(way.at(-2)!, tip)
  const base = (side: number): Spot =>
    [tip[0] - dx * ARROW.length - dy * side * (ARROW.width / 2), tip[1] - dy * ARROW.length + dx * side * (ARROW.width / 2)]
  return { kind: 'area', ink: 'level', rings: [[tip, base(1), base(-1)]] }
}

/** The line that shows where the stair is cut, with a tooth beside the arrow. It goes a little past the stair, but not into a wall. */
function breakLine(across: Across, walls: readonly Polygon[], onPaper: ToPaper): Mark[] {
  const [a, b] = onPaper(across) as [Spot, Spot]
  const [dx, dy] = unit(a, b)
  const width = Math.hypot(b[0] - a[0], b[1] - a[1])
  const at = (along: number, aside: number): Spot => [a[0] + dx * along - dy * aside, a[1] + dy * along + dx * aside]
  const [middle, tooth] = [width * BREAK.aside, Math.min(BREAK.tooth, width * BREAK.largest)]
  const points = [
    at(-BREAK.beyond, 0), at(middle - tooth, 0), at(middle - tooth / 2, tooth), at(middle + tooth / 2, -tooth), at(middle + tooth, 0), at(width + BREAK.beyond, 0),
  ]
  return partsOf(points, walls, 'outside').map((part) => line('edge', part))
}
