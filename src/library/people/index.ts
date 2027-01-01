import type { Id, Item, Point } from '../../core/types'
import { figures } from './figures'
import { personOf as made } from './person'
import type { Person, Silhouette } from './types'

export { CUTS, SKINS, TONES, variantOf } from './looks'
export { seatedOn, seatsAround, seatsOf } from './seats'
export type { Garment, Look, Person, PersonChoice, Seat, Seated, Silhouette } from './types'

/** The scale figures, by posture and age. */
export const people: readonly Person[] = figures.map(made)

const byId = new Map(people.map((person) => [person.id, person]))

export const personOf = (model: Id): Person | undefined => byId.get(model)
export const isPerson = (model: Id): boolean => byId.has(model)

/**
 * A person in a section, a façade or a croquis, for someone who looks towards `ahead` in the project: flat shapes to fill with
 * one tone. In them, u goes to the right of the picture from the place of the person, and v up from the floor of its storey.
 */
export function silhouetteOf({ model, variant, rotation, scale: [wide, deep, tall] = [1, 1, 1] }: Item, [x, y]: Point): Silhouette {
  const person = byId.get(model)
  if (!person) return []
  const [cos, sin] = [Math.cos((rotation * Math.PI) / 180), Math.sin((rotation * Math.PI) / 180)]
  // To see someone wider from the front is to look at it a little more from the side.
  const [a, b] = [(x * cos + y * sin) * deep, (y * cos - x * sin) * wide]
  const size = Math.hypot(a, b) / Math.hypot(x, y)
  const change = (ring: readonly Point[]) => ring.map(([u, v]): Point => [u * size, v * tall])
  return person.silhouette(variant, [a, b]).map(({ outer, holes }) => ({ outer: change(outer), holes: holes.map(change) }))
}
