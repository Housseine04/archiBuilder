import { RULES } from '../core/check'
import type { Candidate, Id, Origin, Point, Seen, Value } from '../core/types'
import { differ } from '../core/values'
import { figureOf, metres, unitOfThickness } from './figures'
import type { Measure, Scale } from './scale'
import type { Figured, Place, Thing, Unit } from './types'

/** A length measured on the picture is less sure than what Claude read there. */
export const MEASURED = 0.7
/** What is written and what is drawn disagree: one of them was misread. */
const DISAGREES = 0.5
/** What the eye may miss at both ends counts once and a half. Beyond that, and beyond this share of the length, they disagree. */
const TOLERATED = { eye: 1.5, share: 0.03 }

/** Two figures this close are the same one, in metres. */
const SAME = 0.001

const rounded = (certainty: number) => Math.round(certainty * 100) / 100

export const UNKNOWN: Value = { status: 'unknown' }

const proposed = (value: number, origin: Origin, certainty: number, candidates: readonly Candidate[] = []): Value =>
  ({ status: 'proposed', value, origin, certainty: rounded(certainty), ...(candidates.length > 0 && { candidates: [...candidates] }) })

/** What makes the values of one sheet. */
export interface Source {
  sheet: Id
  unit: Unit | null
  scale: Scale
  place: Place
}

/** A figure as it is written, and what else it may say. */
export interface Said {
  text: string | undefined
  other?: string | undefined
  isThickness?: boolean
}

export const said = <K extends Figured>(thing: Pick<Thing, 'others'> & { readonly [field in K]?: string }, field: K): Said =>
  ({ text: thing[field], other: thing.others?.[field], isThickness: field === 'thickness' })

const isFar = (place: Place, value: number, drawn: number) => Math.abs(drawn - value) > Math.max(TOLERATED.eye * place.precision, TOLERATED.share * value)

/**
 * A figure that is written beside what it measures. `drawn` is the same length on the picture, when it can be measured: of two readings, the one
 * that fits it alone is right. What can still be meant is kept beside the value, for the architect to choose.
 */
export function written({ sheet, unit, place }: Source, { text, other, isThickness }: Said, at: Point, certainty: number, drawn?: number): Value {
  const read = [text, other].flatMap((one) => {
    const figure = one === undefined ? null : figureOf(one)
    const given = figure?.unit ?? (isThickness ? unitOfThickness(one, unit) : unit)
    return figure && given ? [{ value: metres(figure, given), text: one! }] : []
  })
  const isWrong = ({ value }: { value: number }) => drawn !== undefined && isFar(place, value, drawn)
  const fitting = read.filter((one) => !isWrong(one))
  const [first, second] = fitting.length > 0 ? fitting : read
  if (!first) return UNKNOWN
  const doubt = isWrong(first) || second ? DISAGREES : 1
  return proposed(first.value, { kind: 'written', sheet, at, text: first.text }, certainty * doubt, [
    ...(second ? [{ value: second.value, origin: { kind: 'written', sheet, at, text: second.text } as const, certainty: rounded(certainty * DISAGREES) }] : []),
    ...(isWrong(first) ? foundIn(measured({ sheet, place }, drawn!, at, certainty * DISAGREES)) : []),
  ])
}

/** What a value says and where it comes from, to be kept beside another one. */
const foundIn = (value: Value): Candidate[] => (value.status === 'proposed' ? [{ value: value.value, origin: value.origin, certainty: value.certainty }, ...(value.candidates ?? [])] : [])

/** A value once a sheet has given another figure for it. Null when nothing changes: it is confirmed, or the figure says the same. */
export function withFound(before: Value, found: Value, { place }: Pick<Source, 'place'>): Value | null {
  if (before.status === 'confirmed' || found.status !== 'proposed') return null
  const known = [...foundIn(before), ...(before.status === 'unknown' ? before.candidates ?? [] : [])]
  if (known.length === 0) return found
  // What a sheet writes counts before what another picture measures.
  if (before.status === 'proposed' && before.origin.kind === 'measured' && found.origin.kind === 'written') {
    const far = known.filter((one) => isFar(place, found.value, one.value))
    return far.length === 0 ? found : { ...found, candidates: [...(found.candidates ?? []), ...far] }
  }
  const isSaid = ({ value, origin }: Candidate) => known.some((one) =>
    (origin.kind === 'measured' || one.origin.kind === 'measured' ? !isFar(place, one.value, value) : !differ(one.value, value, SAME)))
  const others = foundIn(found).filter((one) => !isSaid(one))
  return others.length === 0 ? null : { ...before, candidates: [...(before.candidates ?? []), ...others] }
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

export const count = (sheet: Id, { text, other }: Said, at: Point, certainty: number): Value => {
  const [first, ...rest] = [text, other].flatMap((one): Candidate[] => {
    const number = one === undefined ? undefined : figureOf(one)?.number
    return number !== undefined && !RULES.count.problem(number) ? [{ value: number, origin: { kind: 'written', sheet, at, text: one! }, certainty: rounded(certainty * (other === undefined ? 1 : DISAGREES)) }] : []
  })
  return first ? proposed(first.value, first.origin, first.certainty, rest) : UNKNOWN
}

/** A slope, as it is written on a roof: « 35° », or « 70 % », which is its height for what it covers on the plan. */
export const slopeOf = (sheet: Id, text: string, at: Point, certainty: number): Value => {
  const [, number, sign] = /^(\d+(?:[.,]\d+)?) ?(°|%)?$/.exec(text.trim()) ?? []
  if (number === undefined) return UNKNOWN
  const size = Number(number.replace(',', '.'))
  const degrees = sign === '%' ? Math.round(((Math.atan(size / 100) * 180) / Math.PI) * 100) / 100 : size
  return degrees > 0 && degrees < 90 ? proposed(degrees, { kind: 'written', sheet, at, text }, certainty) : UNKNOWN
}

/** Where something was seen, for what has no value of its own. */
export const seenAt = ({ sheet, place }: Source, at: Point, certainty: number, isWritten = false): Seen => ({
  status: 'proposed', certainty: rounded(certainty), origin: isWritten ? { kind: 'written', sheet, at } : { kind: 'measured', sheet, at, precision: place.precision },
})
