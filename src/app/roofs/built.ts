import { capital } from '../../core/french'
import { contentsOf } from '../../core/shape'
import type { Id, Param, Project, Roof, RoofOpening } from '../../core/types'
import { resolve } from '../../core/values'
import { isSloped } from '../../shapes/roofs'
import { dormerWindows, type DormerWindow } from '../../shapes/dormers'
import { roofOf, type BuiltRoof } from '../../roofs'

/** What can be shown of a roof now. */
export type RoofNow =
  | { is: 'flat' }
  | { is: 'built'; made: BuiltRoof; panes: DormerWindow[] }
  /** In French, ready to follow "n'a pas encore de volume : ". */
  | { is: 'waiting'; reason: string }

export function roofNow(project: Project, roof: Roof): RoofNow {
  if (!isSloped(roof)) return { is: 'flat' }
  const answer = roofOf(project, roof)
  return answer.ok ? { is: 'built', made: answer.made, panes: dormerWindows(project, roof, answer.made.dormers).windows } : { is: 'waiting', reason: answer.reason }
}

const isKnown = (project: Project, roof: Roof, opening: RoofOpening) =>
  contentsOf('elements', { ...roof, openings: [opening] }).values.every(({ at, param }) => at[0] !== 'openings' || at[2] === 'window' || resolve(project, param) !== undefined)

/** Why each opening is not in the roof, or not as it is described: one sentence in French. Those that lack a value are not named. */
export function troubles(project: Project, roof: Roof): Map<Id, string> {
  const openings = roof.openings ?? []
  if (!isSloped(roof)) return new Map(openings.map(({ id }) => [id, "Le toit est plat : elle n'est dans aucun versant."]))
  const answer = roofOf(project, roof)
  if (!answer.ok) return new Map()
  const { windows, dormers, left } = answer.made
  const there = new Set([...windows, ...dormers].map(({ id }) => id))
  // The roof gives its reasons for its windows first, then for its dormers.
  const out = (['window', 'dormer'] as const).flatMap((kind) => openings.filter((one) => one.kind === kind && !there.has(one.id) && isKnown(project, roof, one)))
  const found = new Map(out.flatMap(({ id }, i) => (left[i] === undefined ? [] : [[id, `${capital(left[i])}.`]])))
  for (const one of openings) {
    if (one.kind !== 'dormer' || !there.has(one.id)) continue
    const [reason] = dormerWindows(project, { ...roof, openings: [one] }, dormers).left
    if (reason) found.set(one.id, reason)
  }
  return found
}

/** The sides that wait for a value. */
export const unknownSides = (project: Project, roof: Roof): Set<number> => new Set(contentsOf('elements', roof).values.flatMap(({ at, param }) =>
  ((at[0] === 'slopes' || at[0] === 'sides') && isUnknown(project, param) ? [Number(at[1])] : [])))

export const isUnknown = (project: Project, param: Param) => resolve(project, param) === undefined
