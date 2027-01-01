import type { Point } from '../core/types'
import { chain, figureOf, rowOf, strokeOf } from './chain'
import { printed } from './figures'
import type { Look } from './look'
import { words } from './paper'
import type { Ground } from './place'
import { textWidth } from './text'
import type { Mark, Spot } from './types'

/** A curved stretch of an external wall. Its lengths are measured along the line of the wall, as they are given. */
export interface Arc {
  centre: Point
  /** That of the line of the wall. */
  radius: number
  /** Where the line starts, seen from the centre, in radians. */
  start: number
  /** 1 when it goes anticlockwise. */
  turn: 1 | -1
  length: number
  /** Where its openings begin and end along it. */
  jambs: number[]
  /** The radius of the outside face. */
  face: number
  /** 1 when the outside is away from the centre, -1 when it is in the hollow. */
  out: 1 | -1
  /** Where the line of the wall is. */
  line: 'int.' | 'ext.' | 'axe'
  /** Another stretch of the same circle has its radius written. */
  isSaid: boolean
}

/** Places of a chain, with the lengths that are printed between them. */
export interface Row {
  stops: readonly number[]
  figures: readonly number[]
}

/** On paper, in millimetres: no chain goes around the centre of an arc closer than this, without the height of the figures. */
const NARROWEST = 4
/** From a wall to the radius written in front of it, when its hollow has no room. */
const IN_FRONT = 3
/** Between the first chain and the wall, where no thin line goes. */
const CLEAR = 2

/**
 * The chains along a curved wall, the longest outside, with its radius written once. Its figures stay clear of what is `covered`.
 * `placed` tries distances from the wall: no further than `most` in the hollow of an arc.
 */
export function arcChains(arc: Arc, rows: readonly Row[], from: number, mm: number, look: Look, covered: Ground, placed: (chainsAt: (away: number) => Mark[], most: number) => Mark[]): Mark[] {
  const { centre: [x, y], radius, start, turn, length, face, out, isSaid } = arc
  const centre: Spot = [x * mm, y * mm]
  const { font, size: { dimension: size } } = look
  const note = `R ${arc.line} ${figureOf(printed([radius])[0]!, look.dimensions.unit)}`
  const [row, hollow] = [rowOf(look), out === 1 ? Infinity : face * mm - from - NARROWEST - 2 * size]
  const shown = hollow < 0 ? [] : rows.slice(-1 - Math.min(rows.length, Math.floor(hollow / row)))
  if (shown.length === 0) {
    if (isSaid) return []
    const middle = start + (turn * length) / radius / 2
    // In the hollow, or in front of it when there is no room.
    const away = textWidth(note, size, { font }) < face * mm ? (face * mm) / 2 : -Math.abs(radius - face) * mm - IN_FRONT
    return [words('dimension', [centre[0] + away * Math.cos(middle), centre[1] + away * Math.sin(middle) - size / 2], note, size, { font })]
  }
  const depth = (shown.length - 1) * row
  return placed((away) => shown.flatMap(({ stops, figures }, i) => {
    const around = face * mm + out * (away + i * row)
    const reach = turn * out * (i === 0 ? away - CLEAR : strokeOf(i))
    return chain(stops, around / radius, { centre, radius: around, start, turn, reach }, look, { figures, ground: covered, ...(i === shown.length - 1 && !isSaid && { note }) })
  }), hollow - depth)
}
