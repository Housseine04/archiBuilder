import type { Id, Item, Point } from '../../core/types'
import type { Person, Seat, Seated } from './types'

/** Where one sits on the seats of the library, in metres and in the axes of each one. The tests hold them against the volumes. */
const CHAIR = { on: 'chair', x: 0, front: -0.24, back: 0.17, height: 0.46 } as const
const SOFA = { on: 'sofa', front: -0.475, back: 0.1, height: 0.44 } as const
/** The main part of a corner sofa stands this far behind its middle. */
const CORNER = 0.335

const along = (places: readonly number[], behind = 0): Seat[] => places.map((x) => ({ ...SOFA, x, front: SOFA.front + behind, back: SOFA.back + behind }))

/** The first place is the best one: a cushion lies on the last one of a straight sofa. */
const SEATS: Record<Id, Record<string, Seat[]>> = {
  chair: { dining: [CHAIR], arms: [CHAIR], stool: [] },
  sofa: {
    'three': along([-0.62, 0, 0.62]), 'two': along([-0.3275, 0.3275]),
    'corner-right': along([-0.7525, 0.0025], CORNER), 'corner-left': along([0.7525, -0.0025], CORNER),
  },
  armchair: { usual: [{ on: 'sofa', x: 0, front: -0.385, back: 0.25, height: 0.455 }] },
}

/** Where one can sit on a model of the library. Nowhere on most of them. */
export function seatsOf(model: Id, variant?: string): readonly Seat[] {
  const known = SEATS[model]
  return known ? known[variant ?? ''] ?? Object.values(known)[0]! : []
}

/** How far a seat may be from the height that a figure is made for. */
const HEIGHT = 0.03

const turned = ([x, y]: Point, degrees: number): Point => {
  const [cos, sin] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)]
  return [x * cos - y * sin, x * sin + y * cos]
}

/** Where a seated person goes on a place of a seat. Null when it is not made for it. */
export function seatedOn({ sits }: Person, variant: string | undefined, seat: Pick<Item, 'id' | 'at' | 'rotation' | 'scale'>, place: Seat): Seated | null {
  const [wide, deep, tall] = seat.scale ?? [1, 1, 1]
  if (!sits || (sits.on === 'sofa') !== (place.on === 'sofa') || Math.abs(place.height * tall - sits.height) > HEIGHT) return null
  const { hips, behind, calves } = sits.fit(variant)
  // The back against the backrest, unless the legs are too short to hang in front of the seat.
  const at = Math.min(place.back * deep - behind, place.front * deep + calves)
  const [x, y] = turned([place.x * wide, at - hips], seat.rotation)
  return { at: [seat.at[0] + x, seat.at[1] + y], rotation: seat.rotation, seat: seat.id }
}

/** Where the person goes on the seats around a point, the nearest first. The reach goes to the middle of each place, where a finger touches it. */
export function seatsAround(person: Person, variant: string | undefined, seats: readonly Item[], [x, y]: Point, reach: number): Seated[] {
  return seats
    .flatMap((seat) => seatsOf(seat.model, seat.variant).flatMap((place) => {
      const seated = seatedOn(person, variant, seat, place)
      const [wide, deep] = seat.scale ?? [1, 1]
      const [right, back] = turned([place.x * wide, ((place.front + place.back) / 2) * deep], seat.rotation)
      return seated ? [{ seated, gap: Math.hypot(seat.at[0] + right - x, seat.at[1] + back - y) }] : []
    }))
    .filter(({ gap }) => gap <= reach).sort((a, b) => a.gap - b.gap).map(({ seated }) => seated)
}
