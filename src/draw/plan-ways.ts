import { arrivesOn, railingsOf } from '../core/stairs'
import type { Railing, Stair } from '../core/types'
import { resolve } from '../core/values'
import { flatten, pathLength, type Polygon } from '../plan'
import { ribbon } from '../shapes/ribbon'
import { line } from './paper'
import { railingMarks } from './plan-railings'
import { stairMarks, stepsOf } from './plan-stairs'
import type { Of, PlanStorey } from './plan-storey'
import type { Mark, Spot } from './types'

/** The stairs, lifts and railings that a plan shows. */
export interface PlanWays {
  leaving: Stair[]
  /** Stairs of another storey that end on a floor of this one. */
  arriving: Stair[]
  lifts: Of<'lift'>[]
  /** Those of the storey, and those of other storeys along the stairs that are shown. */
  railings: Railing[]
}

export function waysOf({ project, storey, elements, of, compare }: PlanStorey): PlanWays {
  const leaving = of('stair')
  const arriving = elements.filter((element) => element.type === 'stair').filter((stair) => arrivesOn(project, stair, storey))
  return {
    leaving, arriving,
    lifts: elements.filter((element) => element.type === 'lift')
      .filter((lift) => lift.storey === storey.id || ['cut', 'unknown'].includes(compare(lift.base, lift.top))),
    railings: [...of('railing'), ...railingsOf(elements, [...leaving, ...arriving]).filter((railing) => railing.storey !== storey.id)],
  }
}

/** `walls` are those that the plane cuts. */
export function wayMarks(plan: PlanStorey, { leaving, arriving, lifts, railings }: PlanWays, walls: readonly Polygon[] = []): Mark[] {
  const { project, storey, cut, compare, onPaper, shape } = plan
  const stairs = stairMarks(project, leaving, arriving, storey.level, cut, walls.map(shape), onPaper)
  const followed = (railing: Railing) => elementOf(plan, railing.stair)
  return [
    ...stairs.marks,
    ...[...leaving, ...arriving].filter((stair) => stepsOf(project, stair) === null).flatMap((stair) => withoutSteps(plan, stair)),
    ...lifts.flatMap(({ outline, base, top }) => liftMarks(onPaper(flatten(outline, true)), compare(base, top) === 'unknown')),
    ...railings.flatMap((railing) => railingMarks(plan, railing, followed(railing), stairs)),
  ]
}

const elementOf = ({ elements }: PlanStorey, id: string | undefined): Stair | undefined =>
  elements.find((element): element is Stair => element.type === 'stair' && element.id === id)

/** What is known of a stair before its steps are: its line, and the place that it takes. */
function withoutSteps({ project, onPaper }: PlanStorey, { path, width }: Stair): Mark[] {
  const half = (resolve(project, width) ?? 0) / 2
  const band = half > 0 ? ribbon(path, 0, pathLength(path), half, -half) : null
  return [...(band ? [line('incomplete', onPaper(band.outer), true)] : []), line('incomplete', onPaper(flatten(path, false)))]
}

/** The outline of a lift with its cross. */
function liftMarks(outline: Spot[], isIncomplete: boolean): Mark[] {
  const half = Math.floor(outline.length / 2)
  return [
    line(isIncomplete ? 'incomplete' : 'edge', outline, true),
    ...outline.slice(0, half).map((from, i) => line(isIncomplete ? 'incomplete' : 'far-edge', [from, outline[i + half]!])),
  ]
}
