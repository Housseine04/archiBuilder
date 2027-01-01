import type { Command, Height, Ledge, Opening, Param, Value } from '../../core/types'
import { setAll } from '../panels/common'

const UNKNOWN: Value = { status: 'unknown' }
const set = ({ id }: Opening, field: string, to: unknown): Command => ({ do: 'set', in: 'elements', id, field: [field], to })

/** Uprights in place of equal panels: as many as there were, and their places are asked for. */
export const toUnequal = (openings: readonly Opening[]): Command[] => openings.filter(({ mullions }) => !mullions).flatMap((opening) => [
  ...(opening.panels === undefined ? [] : [set(opening, 'panels', null)]),
  set(opening, 'mullions', Array.from({ length: Math.max(1, (opening.panels ?? 1) - 1) }, () => UNKNOWN)),
])

/** As many panels as the uprights made, all equal. */
export const toEqual = (openings: readonly Opening[]): Command[] => openings.flatMap((opening) => (opening.mullions ? [
  set(opening, 'mullions', null), set(opening, 'panels', opening.mullions.length + 1),
] : []))

type Parts = 'mullions' | 'transoms'

/** One more upright or bar, whose place is asked for. */
export const addPart = (openings: readonly Opening[], field: Parts): Command[] =>
  openings.map((opening) => set(opening, field, [...(opening[field] ?? []), UNKNOWN]))

export const removePart = (openings: readonly Opening[], field: Parts, index: number): Command[] => openings.map((opening) => {
  const left = (opening[field] ?? []).filter((_, i) => i !== index)
  return set(opening, field, left.length > 0 ? left : null)
})

export const addLedge = (openings: readonly Opening[], sideOf: (opening: Opening) => Ledge['side']): Command[] =>
  openings.filter(({ ledge }) => !ledge).map((opening) => set(opening, 'ledge', { side: sideOf(opening), out: UNKNOWN, thickness: UNKNOWN, beside: UNKNOWN } satisfies Ledge))

export const addJambs = (openings: readonly Opening[]): Command[] =>
  openings.filter(({ jambs }) => !jambs).map((opening) => set(opening, 'jambs', { start: UNKNOWN, end: UNKNOWN }))

/** One jamb that is square again. Without any, the opening says nothing of them. */
export const squareJamb = (openings: readonly Opening[], jamb: 'start' | 'end'): Command[] => openings.flatMap((opening) => {
  const { [jamb]: _square, ...left } = opening.jambs ?? {}
  return opening.jambs ? [set(opening, 'jambs', Object.keys(left).length > 0 ? left : null)] : []
})

/** The bottom or the top goes with a level. Null gives its own figure back. */
export const followLevel = (openings: readonly Opening[], field: 'sillAt' | 'headAt', to: Height | null): Command[] =>
  setAll('elements', openings, [field], to)

export const without = (openings: readonly Opening[], field: 'ledge' | 'jambs' | 'transoms'): Command[] => setAll('elements', openings, [field], null)

/** Given by hand in the picture. */
export const placePart = (opening: Opening, field: Parts, index: number, to: Param): Command[] =>
  [{ do: 'set', in: 'elements', id: opening.id, field: [field, index], to }]
