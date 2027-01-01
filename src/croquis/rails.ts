import type { Path, Point, Project, Railing } from '../core/types'
import { heightOf, resolve } from '../core/values'
import { flatten, pathLength, pointAt } from '../plan'
import { runsOf } from '../shapes/following'
import type { Place } from './eye'
import type { Subject } from './subject'
import type { Weight } from './tools'

/** Between two uprights, in metres. A croquis does not draw every bar. */
const APART = 0.55
/** Of the lower rail above the floor, or above the noses of the steps. In metres. */
const LOWER = 0.08

export interface RailLine {
  from: Place
  to: Place
  weight: Weight
}

/** Railings that one sees through, as the few lines that an architect draws: both rails and some uprights. */
export const railsOf = ({ project }: Subject): RailLine[] => Object.values(project.elements).flatMap((element) =>
  (element.type !== 'railing' || element.style === 'solid' ? [] : element.stair === undefined ? levelRails(project, element) : stairRails(project, element)))

function levelRails(project: Project, { base: low, height: high, path, style }: Railing): RailLine[] {
  const [base, height] = [heightOf(project, low), resolve(project, high)]
  if (base === undefined || height === undefined) return []
  const points = flatten(path, false)
  return points.slice(1).flatMap((to, i) => {
    const from = points[i]!
    const at = (t: number, z: number): Place => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, base + z]
    const count = countOf(Math.hypot(to[0] - from[0], to[1] - from[1]), style)
    return [
      { from: at(0, height), to: at(1, height), weight: 'edge' as const },
      { from: at(0, LOWER), to: at(1, LOWER), weight: 'thin' as const },
      ...Array.from({ length: count + 1 }, (_, k) => ({ from: at(k / count, 0), to: at(k / count, height), weight: 'thin' as const })),
    ]
  })
}

/** Parallel to the steps, and level beside the landings. Nothing while the stair has no steps. */
function stairRails(project: Project, railing: Railing): RailLine[] {
  const [runs, height] = [runsOf(project, railing), resolve(project, railing.height)]
  if (!runs || height === undefined) return []
  const { path, style } = railing
  const on = (at: number, z: number): Place => [...pointAt(path, at).at, z]
  const stops = bendsOf(path)
  return runs.flatMap((run) => {
    const [start, end] = [run[0]!.at, run.at(-1)!.at]
    const between = (at: number, of: 'nose' | 'foot') => {
      const next = Math.max(1, run.findIndex((knot) => knot.at >= at))
      const [a, b] = [run[next - 1]!, run[next]!]
      return b.at - a.at < 1e-9 ? b[of] : a[of] + ((b[of] - a[of]) * (at - a.at)) / (b.at - a.at)
    }
    const places = [...new Set([...run.map(({ at }) => at), ...stops.filter((at) => at > start && at < end)])].sort((a, b) => a - b)
    const along = (plus: number, weight: Weight) => places.slice(1).map((at, i): RailLine =>
      ({ from: on(places[i]!, between(places[i]!, 'nose') + plus), to: on(at, between(at, 'nose') + plus), weight }))
    const count = countOf(end - start, style)
    const uprights = Array.from({ length: count + 1 }, (_, k) => start + ((end - start) * k) / count)
    return [
      ...along(height, 'edge'), ...along(LOWER, 'thin'),
      ...uprights.map((at): RailLine => ({ from: on(at, between(at, 'foot')), to: on(at, between(at, 'nose') + height), weight: 'thin' })),
    ]
  })
}

const countOf = (length: number, style: Railing['style']) => Math.max(1, Math.round(length / (style === 'glass' ? APART * 3 : APART)))

/** Distances along a path where it turns. */
function bendsOf(path: Path): number[] {
  let length = 0
  return flatten(path, false).flatMap((to: Point, i, points) => {
    const from = points[i - 1]
    length += from ? Math.hypot(to[0] - from[0], to[1] - from[1]) : 0
    return from && i < points.length - 1 ? [Math.min(length, pathLength(path))] : []
  })
}
