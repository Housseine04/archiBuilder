import { arrivesOn, passesStorey, placeAfter, railingsOf } from '../core/stairs'
import type { Path, Point, Railing, Stair } from '../core/types'
import { resolve } from '../core/values'
import { wellsOver } from '../core/wells'
import { flatten, pathLength, type Polygon } from '../plan'
import { contains } from '../plan/polygon'
import { polygonOf } from '../plan/rooms'
import { ribbon } from '../shapes/ribbon'
import { uncovered } from './clip'
import { boxOf, grown, line } from './paper'
import { railingMarks } from './plan-railings'
import { stairMarks, stepsOf } from './plan-stairs'
import type { Of, PlanStorey } from './plan-storey'
import { region } from './region'
import type { Mark, Spot } from './types'

/** On paper: a point this near to the edge of a shape is on it. */
const ON_EDGE = 0.01

/** The stairs, lifts and railings that a plan shows. */
export interface PlanWays {
  leaving: Stair[]
  /** Stairs of another storey that end on a floor of this one. */
  arriving: Stair[]
  /** Those that end under a floor of this one, on the other half of a split level, with the holes that show them. */
  under: Array<{ stair: Stair; holes: Path[] }>
  /** Those that start under the floor and end above it without stopping, with the holes that show what they have under the floor. */
  passing: Array<{ stair: Stair; holes: Path[] }>
  lifts: Of<'lift'>[]
  /** Those of the storey, and those of other storeys along the stairs that are shown. */
  railings: Railing[]
}

export function waysOf({ project, storey, elements, of, above, compare }: PlanStorey): PlanWays {
  const leaving = of('stair')
  const stairs = elements.filter((element) => element.type === 'stair')
  const arriving = stairs.filter((stair) => arrivesOn(project, stair, storey))
  const under = stairs.filter((stair) => !arriving.includes(stair)).flatMap((stair) => {
    const holes = wellsOver(project, stair, storey, of('slab').filter(({ top }) => above(top)! > above(stair.to)!))
    return holes.length > 0 ? [{ stair, holes }] : []
  })
  const passing = stairs.filter((stair) => under.every((one) => one.stair !== stair) && passesStorey(project, stair, storey))
    .map((stair) => ({ stair, holes: wellsOver(project, stair, storey, of('slab')) }))
  return {
    leaving, arriving, under, passing,
    lifts: elements.filter((element) => element.type === 'lift')
      .filter((lift) => lift.storey === storey.id || ['cut', 'unknown'].includes(compare(lift.base, lift.top))),
    railings: [...of('railing'), ...railingsOf(elements, [...leaving, ...arriving, ...passing.map(({ stair }) => stair)]).filter((railing) => railing.storey !== storey.id)],
  }
}

/** `walls` are those that the plane cuts. */
export function wayMarks(plan: PlanStorey, { leaving, arriving, under, passing, lifts, railings }: PlanWays, walls: readonly Polygon[] = []): Mark[] {
  const { project, storey, cut, compare, onPaper, shape } = plan
  const stairs = stairMarks(project, leaving, arriving, storey.level, cut, walls.map(shape), onPaper)
  const followed = (railing: Railing) => elementOf(plan, railing.stair)
  const unfinished = (all: readonly Stair[]) => all.filter((stair) => stepsOf(project, stair) === null).flatMap((stair) => withoutSteps(plan, stair))
  return [
    ...stairs.marks, ...unfinished([...leaving, ...arriving]),
    ...under.flatMap(({ stair, holes }) => inHoles(plan, holes, [...stairMarks(project, [], [stair], storey.level, cut, [], onPaper).marks, ...unfinished([stair])])),
    ...passing.flatMap(({ stair, holes }) => [...throughFloor(plan, stair, holes, walls), ...unfinished([stair])]),
    ...lifts.flatMap(({ outline, base, top }) => liftMarks(onPaper(flatten(outline, true)), compare(base, top) === 'unknown')),
    ...railings.flatMap((railing) => {
      const through = passing.find(({ stair }) => stair.id === railing.stair)
      return railingMarks(plan, railing, followed(railing), stairs, through && ((marks) => inHoles(plan, through.holes, marks)))
    }),
  ]
}

/** What is seen through some holes. */
function inHoles({ shape }: PlanStorey, holes: readonly Path[], marks: readonly Mark[]): Mark[] {
  if (marks.length === 0) return []
  const { minX, minY, maxX, maxY } = grown(boxOf(marks), 1)
  const around: Point[] = [[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY]]
  return uncovered(marks, [{ outer: around, holes: region(holes.flatMap((hole) => polygonOf(hole) ?? [])).map(({ outer }) => shape({ outer, holes: [] }).outer) }])
}

/** A stair that goes through the floor: cut like one that leaves, and hidden under the floor except in the holes. */
function throughFloor({ project, storey, cut, above, onPaper, shape }: PlanStorey, stair: Stair, holes: readonly Path[], walls: readonly Polygon[]): Mark[] {
  const steps = stepsOf(project, stair)
  if (!steps) return []
  const [from, to] = [above(stair.from)!, above(stair.to)!]
  const onFloor = placeAfter(steps.flights, (-from / (to - from)) * steps.risers.length)
  const hidden = region([steps.part(0, onFloor)], holes.flatMap((hole) => polygonOf(hole) ?? [])).map(shape)
  // The circle at its foot stands on the edge of what is hidden: it goes with it.
  const seen = stairMarks(project, [stair], [], storey.level, cut, walls.map(shape), onPaper).marks.filter((mark) => mark.kind !== 'arc' || !hidden.some((one) => contains(one, [...mark.centre], ON_EDGE)))
  return uncovered(seen, hidden)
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
