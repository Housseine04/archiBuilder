import type { Opening, Point, Wall } from '../core/types'
import { resolve } from '../core/values'
import { pathLength } from '../plan'
import { stationsOf } from '../shapes/ribbon'
import { WAITING } from './cut-marks'
import type { Look } from './look'
import { boxOf, line, words } from './paper'
import { bestPlace, placesIn, WEIGHT, type Ground } from './place'
import { facesOf, type PlanOpening } from './plan-openings'
import type { PlanStorey } from './plan-storey'
import type { PlanStructure, PlanWall } from './plan-walls'
import type { Mark, Spot } from './types'

/** On paper, in millimetres: how far the stroke of a jamb goes past the wall, what is shown of an opening without width, and how far its name may go. */
const PAST = 1.6
const START = 2.4
const AROUND = 14
/** What a millimetre away from the opening costs: a name far from it would be read as the name of something else. */
const PULL = 2.5

/** An opening that cannot be drawn, in a place that is partly known: its width is missing, or the thickness of its wall. */
export interface WaitingOpening {
  opening: Opening
  wall: Wall
  /** The wall as it is drawn. Absent while its thickness is unknown. */
  drawn: PlanWall | undefined
  /** The jambs that are known, or the middle, along the path of the wall. */
  known: number[]
  /** The ways in which the opening goes from a place that is known, along that path, while its width is missing. */
  ways: readonly (1 | -1)[]
}

export function waitingOpenings({ project, of }: PlanStorey, { walls, thin }: PlanStructure): WaitingOpening[] {
  return of('opening').flatMap((opening): WaitingOpening[] => {
    const drawn = walls.find(({ wall }) => wall.id === opening.wall)
    const wall = drawn?.at === 'below' ? undefined : drawn?.wall ?? thin.find(({ id }) => id === opening.wall)
    const [position, width] = [resolve(project, opening.position), resolve(project, opening.width)]
    if (!wall || position === undefined || (drawn && width !== undefined)) return []
    const known = [position, ...(width === undefined ? [] : [position + width])].filter((at) => at >= 0 && at <= pathLength(wall.path))
    return known.length > 0 ? [{ opening, wall, drawn, known, ways: width !== undefined ? [] : opening.anchor === 'middle' ? [1, -1] : opening.anchor === 'end' ? [-1] : [1] }] : []
  })
}

/** The place of a jamb, or of a middle, on the faces of the wall. */
function facesAt({ wall, drawn }: WaitingOpening, at: number): { left: Point; right: Point; middle: Point; out: Point } {
  const offsets = drawn ? facesOf(drawn) : { left: 0, right: 0 }
  const length = pathLength(wall.path)
  const isLast = at >= length - 1e-6
  const station = isLast ? stationsOf(wall.path, length / 2, length).at(-1)! : stationsOf(wall.path, at, length)[0]!
  const on = (offset: number): Point => [station.at[0] + station.left[0] * offset, station.at[1] + station.left[1] * offset]
  return { left: on(offsets.left), right: on(offsets.right), middle: on((offsets.left + offsets.right) / 2), out: station.left }
}

/** A stroke across the wall at each place that is known, with the start of the opening where its width is missing. */
export const waitingMarks = (waiting: readonly WaitingOpening[], onPaper: PlanStorey['onPaper']): Mark[] => waiting.flatMap((one) => one.known.flatMap((at): Mark[] => {
  const { left, right, out: [ox, oy] } = facesAt(one, at)
  const [[ax, ay], [bx, by]] = onPaper([left, right]) as [Spot, Spot]
  return [
    ...(one.drawn ? one.ways.map((way): Mark => {
      const [dx, dy] = [oy * START * way, -ox * START * way]
      return { kind: 'area', ink: 'incomplete', rings: [[[ax, ay], [bx, by], [bx + dx, by + dy], [ax + dx, ay + dy]]], colour: WAITING }
    }) : []),
    line('incomplete', [[ax + ox * PAST, ay + oy * PAST], [bx - ox * PAST, by - oy * PAST]]),
  ]
}))

/** The names of the openings that wait for a value, as the title block gives them: each one beside its opening, where it covers the least. */
export function waitingNames(waiting: readonly WaitingOpening[], unfinished: readonly PlanOpening[], onPaper: PlanStorey['onPaper'], ground: Ground, { font, size: { label } }: Look): Mark[] {
  const all = [
    ...waiting.map((one) => ({ opening: one.opening, places: one.known.map((at) => facesAt(one, at).middle) })),
    ...unfinished.map(({ opening, polygon: { outer } }) => ({ opening, places: outer })),
  ]
  return all.flatMap(({ opening: { name }, places }) => {
    const spots = onPaper(places)
    const middle: Spot = [0, 1].map((axis) => spots.reduce((sum, spot) => sum + spot[axis]!, 0) / spots.length) as [number, number]
    const text = (at: Spot) => words('incomplete', at, name ?? '?', label, { font })
    const around = { minX: middle[0] - AROUND, maxX: middle[0] + AROUND, minY: middle[1] - AROUND, maxY: middle[1] + AROUND }
    const found = bestPlace(placesIn(around, 1), middle, (at) => {
      const weight = ground.under(boxOf([text(at)]))
      return weight < WEIGHT.text ? weight : null
    }, PULL)
    const marks = found ? [text(found.place)] : []
    ground.add(marks, WEIGHT.text)
    return marks
  })
}
