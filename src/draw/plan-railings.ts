import type { Railing, Stair } from '../core/types'
import { heightOf } from '../core/values'
import { pathLength, type Polygon } from '../plan'
import { RAILING } from '../shapes/display'
import { runsOf } from '../shapes/following'
import { ribbon } from '../shapes/ribbon'
import { edgesOutside } from './cut-marks'
import { line } from './paper'
import { planeFor, type StairMarks } from './plan-stairs'
import type { PlanStorey } from './plan-storey'
import type { Ink, Mark } from './types'

/** Heights that differ by less than this are the same, in metres. */
const SAME = 1e-6

/**
 * A railing seen from above. One that follows a stair is cut where the stair is, and one of a lower storey is seen along its steps.
 * `underFloor` is given when its stair goes on through the floor of this storey: it keeps what the holes of that floor show.
 */
export function railingMarks(plan: PlanStorey, railing: Railing, stair: Stair | undefined, { lower, front }: StairMarks, underFloor?: (marks: Mark[]) => Mark[]): Mark[] {
  const { project, storey, cut, above, onPaper } = plan
  const { path, style } = railing
  const width = style === 'solid' ? RAILING.solid : RAILING.rail.width
  const band = (from: number, to: number): Polygon[] => [ribbon(path, from, to, width / 2, -width / 2)].filter((one) => one !== null)
  const whole = (ink: Ink) => band(0, pathLength(path)).map(({ outer }) => line(ink, onPaper(outer), true))
  if (!stair) return whole('edge')

  const [runs, floor, base, from] = [runsOf(project, railing), heightOf(project, { level: storey.level }), heightOf(project, railing.base), above(stair.from)]
  if (!runs || floor === undefined || base === undefined || from === undefined) return whole('incomplete')
  const plane = floor + (stair.storey === storey.id || underFloor ? planeFor(from, cut) : Infinity)
  const isSeen = (nose: number) => railing.storey === storey.id || nose > base + SAME

  const spans: { from: number; to: number; ink: Ink; isUnder: boolean }[] = []
  for (const run of runs) {
    for (const [i, b] of run.slice(1).entries()) {
      const a = run[i]!
      if (!isSeen(Math.max(a.nose, b.nose))) continue
      const reached = [floor, plane].map((height) => (height - a.foot) / (b.foot - a.foot)).filter((part) => part > 0 && part < 1).sort((p, q) => p - q)
      const stops = [a.at, ...reached.map((part) => a.at + (b.at - a.at) * part), b.at]
      stops.slice(1).forEach((to, k) => {
        const middle = (stops[k]! + to) / 2
        const foot = a.foot + ((b.foot - a.foot) * (middle - a.at)) / (b.at - a.at)
        const ink: Ink = foot > plane ? 'above' : 'edge'
        const isUnder = underFloor !== undefined && foot < floor
        const last = spans.at(-1)
        if (last?.ink === ink && last.isUnder === isUnder && Math.abs(last.to - stops[k]!) < SAME) last.to = to
        else spans.push({ from: stops[k]!, to, ink, isUnder })
      })
    }
  }
  const hiding = (ink: Ink) => (ink === 'above' ? lower : stair.storey === storey.id ? [] : front)
  return spans.flatMap(({ from, to, ink, isUnder }) => {
    const marks = edgesOutside(ink, band(from, to), hiding(ink), onPaper)
    return isUnder ? underFloor!(marks) : marks
  })
}
