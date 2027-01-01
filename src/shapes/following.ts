import { memo } from '../core/memo'
import { arcSteps, flatten, segmentsOf } from '../core/path'
import type { Path, Point, Project, Railing } from '../core/types'
import { find, heightOf } from '../core/values'
import { RAILING } from './display'
import { placesOf, type StairPlace, type StairPlaces } from './stair-places'

/** What is under a railing at a distance along its path. */
export interface Knot {
  at: number
  /** From where its height is counted: the line of the noses over the steps, the floor elsewhere. */
  nose: number
  /** What it stands on. */
  foot: number
}

/** A part of a railing without a break: even between two knots. */
export type Run = Knot[]

/** Lengths and heights that differ by less than this are the same, in metres. */
const SAME = 1e-6
/** How far beside a place the two sides of a break are looked at, in metres. */
const ASIDE = 2e-6
/** How near the place of a break is found, in metres. */
const FINEST = 1e-4
/** How far from a straight line a handrail still looks straight, in metres. */
const UNSEEN = 0.005
/** A break that the handrail hides is not one. In metres. */
const HIDDEN = RAILING.rail.height
/** No flight is narrower: what is under a railing is looked at this often, in metres. */
const OFTEN = 0.25

const kept = memo<Railing, Run[] | null>()

/** What a railing stands on when it follows a stair. Null while the stair has no steps, or when a height is unknown. */
export function runsOf(project: Project, railing: Railing): Run[] | null {
  const stair = railing.stair === undefined ? undefined : find(project.elements, railing.stair)
  const base = heightOf(project, railing.base)
  return kept(railing, [stair, project.globals, project.levels], () => {
    const places = stair?.type === 'stair' ? placesOf(project, stair) : null
    return places && base !== undefined ? makeRuns(railing.path, places, base) : null
  })
}

/** A stair that passes over itself has two heights at one place: the railing starts at its foot or at its head, whichever makes it go evenly. */
function makeRuns(path: Path, stair: StairPlaces, base: number): Run[] {
  const up = follow(path, stair, base, stair.from)
  if (up.length === 1) return up
  const down = follow(path, stair, base, stair.to)
  const broken = (runs: Run[]) => runs.slice(1).reduce((sum, [first], i) => sum + Math.abs(first!.nose - runs[i]!.at(-1)!.nose), 0)
  return broken(down) < broken(up) - SAME ? down : up
}

function follow(path: Path, stair: StairPlaces, base: number, start: number): Run[] {
  const runs: Run[] = []
  let height = start
  const add = (from: number, to: number, a: StairPlace, b: StairPlace) => {
    const [first, last] = [{ at: from, nose: a.nose, foot: a.foot }, { at: to, nose: b.nose, foot: b.foot }]
    const end = runs.at(-1)?.at(-1)
    height = b.nose
    if (end && Math.abs(end.nose - first.nose) < HIDDEN && Math.abs(end.foot - first.foot) < HIDDEN) runs.at(-1)!.push(last)
    else runs.push([first, last])
  }

  for (const { from, to, start: begin, length } of partsOf(path)) {
    const look = (t: number): StairPlace => {
      const at: Point = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]
      const places = stair.near(at, base, RAILING.beside)
      if (places.length === 0) return { part: '', nose: base, foot: base, gap: 0 }
      const least = Math.min(...places.map(({ gap }) => gap))
      // On a landing where the next steps begin to rise, the highest counts. Of two flights, the one where the railing already is.
      const jump = ({ nose }: StairPlace) => Math.max(0, Math.abs(nose - height) - stair.riser - SAME)
      return places.filter(({ gap }) => gap - least < SAME).sort((a, b) => jump(a) - jump(b) || b.nose - a.nose || b.foot - a.foot)[0]!
    }
    const split = (a: number, b: number): void => {
      const [first, middle, last] = [look(a + ASIDE / length), look((a + b) / 2), look(b - ASIDE / length)]
      if (first.part === last.part && middle.part === first.part) return add(begin + a * length, begin + b * length, first, last)
      const half = (a + b) / 2
      if ((b - a) * length < FINEST) {
        add(begin + a * length, begin + half * length, first, first)
        add(begin + half * length, begin + b * length, last, last)
        return
      }
      split(a, half)
      split(half, b)
    }
    const often = Math.ceil(length / OFTEN)
    const stops = [...Array.from({ length: often + 1 }, (_, i) => i / often), ...stair.lines.flatMap((line) => meeting(from, to, line))].sort((a, b) => a - b)
    stops.forEach((stop, i) => {
      const before = stops[i - 1]
      if (before !== undefined && (stop - before) * length > 2 * ASIDE) split(before, stop)
    })
  }
  return runs.map(simpler)
}

/** The fewest knots that say the same. */
function simpler(run: Run): Run {
  const [first, last] = [run[0]!, run.at(-1)!]
  const off = run.map(({ at, nose, foot }) => {
    const t = (at - first.at) / (last.at - first.at)
    return Math.max(Math.abs(first.nose + (last.nose - first.nose) * t - nose), Math.abs(first.foot + (last.foot - first.foot) * t - foot))
  })
  const furthest = off.indexOf(Math.max(...off))
  return off[furthest]! < UNSEEN ? [first, last] : [...simpler(run.slice(0, furthest + 1)), ...simpler(run.slice(furthest)).slice(1)]
}

/** The straight parts of a path, short ones along its curves, with their distance from its start. */
export function partsOf(path: Path): { from: Point; to: Point; start: number; length: number }[] {
  const points = flatten(path, false)
  let start = 0
  return segmentsOf(path, false).flatMap(({ length, arc }) => {
    const steps = arc ? arcSteps(arc.sweep, arc.radius) : 1
    return Array.from({ length: steps }, () => length / steps)
  }).map((length, i) => {
    const part = { from: points[i]!, to: points[i + 1]!, start, length }
    start += length
    return part
  })
}

/** Where a line across the stair, as far as a railing can be from it, crosses a part: between 0 and 1 along it. */
function meeting(from: Point, to: Point, [a, b]: readonly [Point, Point]): number[] {
  const [dx, dy, ex, ey] = [to[0] - from[0], to[1] - from[1], b[0] - a[0], b[1] - a[1]]
  const cross = dx * ey - dy * ex
  if (Math.abs(cross) < 1e-12) return []
  const [ax, ay] = [a[0] - from[0], a[1] - from[1]]
  const [t, s] = [(ax * ey - ay * ex) / cross, (ax * dy - ay * dx) / cross]
  const beyond = (2 * RAILING.beside) / Math.hypot(ex, ey)
  return t > 0 && t < 1 && s >= -beyond && s <= 1 + beyond ? [t] : []
}
