import { RULES } from '../core/check'
import type { Id, Origin, Point, Seen, Value } from '../core/types'
import { figureOf, metres } from './figures'
import type { Measure, Scale } from './scale'
import type { Place, Unit } from './types'

/** A length measured on the picture is less sure than what Claude read there. */
const MEASURED = 0.7
/** What is written and what is drawn disagree: one of them was misread. */
const DISAGREES = 0.5
/** What the eye may miss at both ends counts once and a half. Beyond that, and beyond this share of the length, they disagree. */
const TOLERATED = { eye: 1.5, share: 0.03 }

const rounded = (certainty: number) => Math.round(certainty * 100) / 100

export const UNKNOWN: Value = { status: 'unknown' }

const proposed = (value: number, origin: Origin, certainty: number): Value => ({ status: 'proposed', value, origin, certainty: rounded(certainty) })

/** What makes the values of one sheet. */
export interface Source {
  sheet: Id
  unit: Unit | null
  scale: Scale
  place: Place
}

/** A figure that is written beside what it measures. `drawn` is the same length on the picture, when it can be measured. */
export function written({ sheet, unit, place }: Source, text: string | undefined, at: Point, certainty: number, drawn?: number): Value {
  const figure = text === undefined ? null : figureOf(text)
  if (!figure || (!figure.unit && !unit)) return UNKNOWN
  const value = metres(figure, figure.unit ?? unit!)
  const isFar = drawn !== undefined && Math.abs(drawn - value) > Math.max(TOLERATED.eye * place.precision, TOLERATED.share * value)
  return proposed(value, { kind: 'written', sheet, at, text: text! }, isFar ? certainty * DISAGREES : certainty)
}

/** A length between two points: exact when written figures give both. */
export function between(source: Source, [a, b]: readonly [Point, Point], value: number, at: Point, certainty: number): Value {
  const { sheet, place } = source
  if (place.isWritten(a) && place.isWritten(b)) {
    const beside = figureBeside(source, a, b)
    return proposed(value, { kind: 'written', sheet, at, ...(beside && Math.abs(beside.length - value) < 0.001 && { text: beside.figure.text }) }, certainty)
  }
  return measured({ sheet, place }, value, at, certainty)
}

/** A length that nobody wrote, to the centimetre. */
export const measured = ({ sheet, place }: Pick<Source, 'sheet' | 'place'>, value: number, at: Point, certainty: number): Value =>
  proposed(Math.round(value * 100) / 100, { kind: 'measured', sheet, at, precision: place.precision }, certainty * MEASURED)

/** The figure that runs beside two points of a wall, from one to the other: the closest one. */
export function figureBeside({ place, scale }: Source, a: Point, b: Point): Measure | undefined {
  const [c, d] = [place.measured(a), place.measured(b)]
  const axis = Math.abs(c[0] - d[0]) > Math.abs(c[1] - d[1]) ? 0 : 1
  const [low, high] = [Math.min(c[axis], d[axis]), Math.max(c[axis], d[axis])]
  const gapOf = ({ figure }: Measure) => {
    const [from, to] = figure.ends.map((end) => place.metres(end)[axis]).sort((p, q) => p - q) as [number, number]
    return Math.max(Math.abs(from - low), Math.abs(to - high))
  }
  const isStraight = ({ figure: { ends: [p, q] } }: Measure) => Math.abs(p[1 - axis]! - q[1 - axis]!) < Math.abs(p[axis] - q[axis]) * 0.05
  return scale.measures.filter((measure) => isStraight(measure) && gapOf(measure) <= place.precision).sort((p, q) => gapOf(p) - gapOf(q))[0]
}

export const count = (sheet: Id, text: string, at: Point, certainty: number): Value => {
  const figure = figureOf(text)
  return figure && !RULES.count.problem(figure.number) ? proposed(figure.number, { kind: 'written', sheet, at, text }, certainty) : UNKNOWN
}

/** Where something was seen, for what has no value of its own. */
export const seenAt = ({ sheet, place }: Source, at: Point, certainty: number, isWritten = false): Seen => ({
  status: 'proposed', certainty: rounded(certainty), origin: isWritten ? { kind: 'written', sheet, at } : { kind: 'measured', sheet, at, precision: place.precision },
})
