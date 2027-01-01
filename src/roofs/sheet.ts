import { paceOf } from './eaves'
import { rimsOf, type Footprint } from './footprint'
import { sunk } from './sink'
import { cosOf } from './slopes'
import { topOf } from './top'
import type { Answer, RoofForm, Surface } from './types'

export interface Sheets {
  /** From the top to the underside. */
  surfaces: Surface[]
  /** The edge of the top. */
  print: Footprint
}

/** Nothing that a person draws on purpose: many very short sides with very different slopes. */
export const UNKNOWN_LAYERS = 'ses pentes se croisent trop près les unes des autres pour calculer ses couches'

/** The limits of the layers of a roof, at some depths of which the first one is 0. */
export function sheetsOf(form: RoofForm, depths: readonly number[]): Answer<Sheets> {
  const made = topOf(form)
  if (!made.ok) return made
  const { surface: top, print, named } = made.made
  const isOne = form.eaves === 'plumb' && top.every(({ slope }) => slope === top[0]!.slope)
  const under = isOne ? depths.slice(1).map((depth) => top.map((plane) => ({ ...plane, level: plane.level - depth / cosOf(plane.slope) })))
    : sunk(top, rimsOf(print, (line) => (form.eaves === 'square' ? paceOf(line) : 0)), depths.slice(1), ({ slope }) => 1 / cosOf(slope))?.map(named)
  return under ? { ok: true, made: { print, surfaces: [top, ...under] } } : { ok: false, reason: UNKNOWN_LAYERS }
}
