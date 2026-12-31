import type { Stair } from '../core/types'
import { flatten, pathLength } from '../plan'
import { RAILING } from '../shapes/display'
import { ribbon } from '../shapes/ribbon'
import { line } from './paper'
import { stairMarks, stepsOf } from './plan-stairs'
import type { Of, PlanStorey } from './plan-storey'
import type { Mark, Spot } from './types'

/** The stairs, lifts and railings that a plan shows. */
export interface PlanWays {
  leaving: Stair[]
  /** Stairs of a lower storey that end on this floor. */
  arriving: Stair[]
  lifts: Of<'lift'>[]
}

export function waysOf({ storey, elements, of, above, compare }: PlanStorey): PlanWays {
  return {
    leaving: of('stair'),
    arriving: elements.filter((element) => element.type === 'stair').filter((stair) => stair.storey !== storey.id && above(stair.to) === 0),
    lifts: elements.filter((element) => element.type === 'lift')
      .filter((lift) => lift.storey === storey.id || ['cut', 'unknown'].includes(compare(lift.base, lift.top))),
  }
}

export function wayMarks({ project, storey, cut, of, compare, onPaper }: PlanStorey, { leaving, arriving, lifts }: PlanWays): Mark[] {
  return [
    ...stairMarks(project, leaving, arriving, storey.level, cut, onPaper),
    ...[...leaving, ...arriving].filter((stair) => stepsOf(project, stair) === null).map((stair) => line('incomplete', onPaper(flatten(stair.path, false)))),
    ...lifts.flatMap(({ outline, base, top }) => liftMarks(onPaper(flatten(outline, true)), compare(base, top) === 'unknown')),
    ...of('railing').flatMap(({ path, style }) => {
      const width = style === 'solid' ? RAILING.solid : RAILING.rail.width
      const band = ribbon(path, 0, pathLength(path), width / 2, -width / 2)
      return band ? [line('edge', onPaper(band.outer), true)] : []
    }),
  ]
}

/** The outline of a lift with its cross. */
function liftMarks(outline: Spot[], isIncomplete: boolean): Mark[] {
  const half = Math.floor(outline.length / 2)
  return [
    line(isIncomplete ? 'incomplete' : 'edge', outline, true),
    ...outline.slice(0, half).map((from, i) => line(isIncomplete ? 'incomplete' : 'far-edge', [from, outline[i + half]!])),
  ]
}
