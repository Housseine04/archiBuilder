import type { Command, Id, Point, Settings, Surroundings, Value } from '../core/types'
import { toLocal, type Globe } from './frame'
import { creditsOf } from './credits'
import type { Extract } from './types'

/** Every change of the surroundings, for `apply()`. One list is one gesture, and one step to undo. */

const set = (field: Array<string | number>, to: unknown): Command => ({ do: 'settings', field: ['around', ...field], to })
const given = (value: number): Value => ({ status: 'confirmed', value, origin: { kind: 'architect' } })

/**
 * Another place, or the same one collected again. `label` is its address, when one was searched. `middle` is the middle of the building, in project axes: it goes on the chosen place.
 * What the architect gave for missing heights stays. Collecting again near the same place also keeps the position and the corrections.
 */
export function placeAt(extract: Extract, label: string | null, middle: Point, north: number | undefined, before?: { around: Surroundings; centre: Globe }): Command[] {
  const heights = before?.around.heights ?? { storey: { status: 'unknown' }, building: { status: 'unknown' }, tree: { status: 'unknown' } }
  const shift = before ? toLocal(extract.centre)(before.centre) : null
  const isSame = shift !== null && Math.hypot(...shift) < SAME_PLACE
  const turn = ((90 - (north ?? 90)) * Math.PI) / 180
  const middleAt: Point = [-(middle[0] * Math.cos(turn) - middle[1] * Math.sin(turn)), -(middle[0] * Math.sin(turn) + middle[1] * Math.cos(turn))]
  const around: Surroundings = {
    extract: extract.id,
    at: isSame ? [before!.around.at[0] + shift[0], before!.around.at[1] + shift[1]] : middleAt,
    zero: isSame ? before!.around.zero : { status: 'unknown' },
    heights,
    corrections: isSame ? before!.around.corrections : {},
    credits: creditsOf(extract),
  }
  // The sun follows the place.
  return [{ do: 'settings', field: ['around'], to: around }, { do: 'settings', field: ['location'], to: { ...extract.centre, ...(label && { name: label }) } }]
}

/** A building that stays within this distance was not moved to another place. */
const SAME_PLACE = 250

/** The building moved and turned on its plot, in one gesture. Without a north, its direction stays as it is, or stays a question. */
export const standAt = (at: Point, north: number | null): Command[] =>
  [set(['at'], at), ...(north === null ? [] : [{ do: 'settings' as const, field: ['north'], to: given(((north % 360) + 360) % 360) }])]

export const giveZero = (height: number): Command[] => [set(['zero'], given(height))]
/** Null makes it unknown again. */
export const giveHeight = (field: keyof Surroundings['heights'], height: number | null): Command[] => [set(['heights', field], height === null ? { status: 'unknown' } : given(height))]
export const hide = (ids: readonly Id[]): Command[] => ids.map((id) => set(['corrections', id], { hidden: true }))
export const correct = (id: Id, height: number): Command[] => [set(['corrections', id], { height })]
/** As the map gives it again. */
export const restore = (ids: readonly Id[]): Command[] => ids.map((id) => set(['corrections', id], undefined))
/** The land of the project keeps the height of level 0,00 that was given with them. */
export const removeSurroundings = ({ around, ground }: Pick<Settings, 'around' | 'ground'> = {}): Command[] =>
  [...(ground && around && around.zero.status !== 'unknown' ? [{ do: 'settings' as const, field: ['ground', 'zero'], to: around.zero }] : []), set([], undefined)]
