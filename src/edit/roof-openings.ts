import { capital } from '../core/french'
import type { Id, Param, Point, Project, Roof, RoofOpening } from '../core/types'
import { resolve } from '../core/values'
import { roofOf } from '../roofs'
import { given } from './change'
import { ghost, measure } from './ghost'
import { FINEST, JOINED, STILL } from './limits'
import { gap, rounded } from './plane'
import { placeIn, pointAt, slopeAt, type SlopePlace } from './roofs'
import { stepOf } from './snap'
import type { Bench } from './tool'
import type { Overlay, Touch } from './types'

const NO_SLOPE = 'Placez-la dans un versant.'
const NO_SIZE = 'Glissez dans le versant pour donner sa taille.'
const UNKNOWN: Param = { status: 'unknown' }

/** An opening of a roof in plan. Null while its place or its width is unknown. The depth of a dormer is where its own roof ends. */
export function outlineOf(project: Project, roof: Roof, opening: RoofOpening): Point[] | null {
  const { side } = opening
  const [position, up, width] = [opening.position, opening.up, opening.width].map((param) => resolve(project, param))
  if (position === undefined || up === undefined || width === undefined) return null
  const length = opening.kind === 'window' ? resolve(project, opening.length) : depthOf(project, roof, { ...opening, up })
  const corners = [[position, up], [position + width, up], [position + width, up + (length ?? 0)], [position, up + (length ?? 0)]]
    .map(([along, height]) => pointAt(project, roof, { side, along: along!, up: height! }))
  return corners.every((corner) => corner !== null) ? corners : null
}

function depthOf(project: Project, roof: Roof, { id, side, up }: { id: Id; side: number; up: number }): number | undefined {
  const answer = roofOf(project, roof)
  const dormer = answer.ok ? answer.made.dormers.find((one) => one.id === id) : undefined
  const reached = dormer?.lines.flatMap(({ from, to }) => [from, to]).map(([x, y]) => placeIn(project, roof, side, [x, y])?.up ?? up)
  return reached && Math.max(...reached) - up
}

/** Why a roof as it will be leaves out an opening that it did not leave out before. */
export function newProblem(project: Project, before: Roof, after: Roof): string | null {
  const leftOut = (roof: Roof) => {
    const answer = roofOf(project, roof)
    return answer.ok ? answer.made.left : []
  }
  const known = leftOut(before)
  const reason = leftOut(after).find((one) => !known.includes(one))
  return reason === undefined ? null : `${capital(reason)}.`
}

/** A distance that keeps to whole steps, and that is never before the edge. */
const settled = (value: number, { reach, isFree }: Touch) => Math.max(0, rounded(value, isFree ? FINEST : stepOf(reach)))

/** `to` is null while the hand only touches: what was placed last is then placed again, around the hand. */
export function placed(bench: Bench, roof: Roof, kind: RoofOpening['kind'], { id, press }: { id: Id; press: Touch }, to: Touch | null): RoofOpening | { problem: string } {
  const { project } = bench.scene()
  const start = slopeAt(project, roof, press.at)
  const end = start && (to ? placeIn(project, roof, start.side, to.at) : start)
  if (!start || !end) {
    const answer = roofOf(project, roof)
    return { problem: answer.ok ? NO_SLOPE : `${capital(answer.reason)}.` }
  }
  const last = Object.values(project.elements).flatMap((one) => (one.type === 'roof' ? one.openings ?? [] : [])).findLast((one) => one.kind === kind)
  const from = (a: number, b: number) => [settled(Math.min(a, b), press), settled(Math.max(a, b), press)] as const
  if (!to) {
    const [width, length] = [last && resolve(project, last.width), last?.kind === 'window' ? resolve(project, last.length) : 0]
    if (!last || width === undefined || length === undefined) return { problem: NO_SIZE }
    const { name: _, ...same } = last
    return { ...same, id, side: start.side, position: given(settled(start.along - width / 2, press)), up: given(settled(start.up - length / 2, press)) }
  }
  const [[left, right], [low, high]] = [from(start.along, end.along), from(start.up, end.up)]
  if (right - left <= JOINED || (kind === 'window' && high - low <= JOINED)) return { problem: NO_SIZE }
  const place = { id, side: start.side, position: given(left), up: given(low), width: given(right - left) }
  if (kind === 'window') return { ...place, kind, length: given(high - low) }
  const { height = UNKNOWN, walls = UNKNOWN, slopes = {}, overhang } = last?.kind === 'dormer' ? last : {}
  return { ...place, kind, height, walls, slopes, ...(overhang && { overhang }) }
}

/** The opening as the hand moves it in its slope. Null while it does not move. */
export function moved(bench: Bench, roof: Roof, { id, press }: { id: Id; press: Touch }, to: Touch): RoofOpening | null {
  const { project } = bench.scene()
  const own = roof.openings!.find((one) => one.id === id)!
  const [start, end, position, up] = [placeIn(project, roof, own.side, press.at), placeIn(project, roof, own.side, to.at), resolve(project, own.position), resolve(project, own.up)]
  if (!start || !end || position === undefined || up === undefined || gap(press.at, to.at) <= to.reach * STILL) return null
  return { ...own, position: given(settled(position + end.along - start.along, to)), up: given(settled(up + end.up - start.up, to)) }
}

/** An opening as it will be, with its distances to the start and to the foot of its slope. */
export function openingMarks(bench: Bench, roof: Roof, opening: RoofOpening): Overlay[] {
  const { project } = bench.scene()
  const ring = outlineOf(project, roof, opening)
  const [position, up, width] = [resolve(project, opening.position), resolve(project, opening.up), resolve(project, opening.width)]
  if (!ring || position === undefined || up === undefined || width === undefined) return []
  const at = (place: Omit<SlopePlace, 'side'>): Point => pointAt(project, roof, { side: opening.side, ...place })!
  return [
    ghost([ring]), measure(at({ along: 0, up }), ring[0]!, 'position', position),
    measure(at({ along: position + width / 2, up: 0 }), at({ along: position + width / 2, up }), 'up', up),
    measure(ring[0]!, ring[1]!, 'width', width), ...(opening.kind === 'window' ? [measure(ring[1]!, ring[2]!, 'length', resolve(project, opening.length))] : []),
  ]
}
