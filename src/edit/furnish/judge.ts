import type { Id } from '../../core/types'
import { distanceTo } from '../../plan/polygon'
import { dot, gap } from '../plane'
import type { Layout, Option, Place, Step } from './layout'
import { distance, overlap } from './shapes'

/** How well a group stands at a place, in the same unit as the value of a group. */
export type Judge = NonNullable<Option['judge']>

const least = (values: readonly number[], most: number) => Math.min(most, ...values)

export const toDoor = ({ middle }: Place, { space }: Layout, most = 3): number =>
  least(space.ways.filter(({ isDoor }) => isDoor).map(({ at }) => gap(at, middle)), most)

export const toWindow = ({ middle }: Place, { space }: Layout, most = 3): number =>
  least(space.windows.map(({ at }) => gap(at, middle)), most)

/** The first group of the layout that has this model. */
export const placeOfModel = ({ places }: Layout, model: string): Place | undefined =>
  places.find(({ group }) => group.parts.some((part) => part.model === model))

/** In a corner, or against another piece. */
export const isSnug = ({ left, right }: Place): boolean => Math.min(left, right) < 0.06
export const isCentred = ({ left, right }: Place): boolean => Math.abs(left - right) < 0.06

/** In a corner of the room. In metres from its middle: a plant is no larger than that. */
export const isInCorner = ({ side, middle }: Place): boolean => {
  const along = side ? dot([middle[0] - side.from[0], middle[1] - side.from[1]], side.along) : Infinity
  return along < 0.65 || (side !== null && side.length - along < 0.65)
}

/** Windows behind, in front, or at the side of someone whose back is to the wall. */
export function windowsAround({ side, solids }: Place, { space }: Layout): { behind: boolean; aside: boolean } {
  const lit = space.windows.map(({ shape, at }) => {
    const wall = space.sides.find((one) => Math.abs(dot([at[0] - one.from[0], at[1] - one.from[1]], one.into)) < 0.02)
    return { shape, turn: side && wall ? dot(side.into, wall.into) : 0 }
  })
  return {
    behind: lit.some(({ shape, turn }) => turn > 0.7 && solids.some((solid) => overlap(solid, shape))),
    aside: side !== null && lit.some(({ turn }) => Math.abs(turn) < 0.5),
  }
}

/** Whether a door is in the wall that the group stands against. */
export const sharesDoor = ({ side }: Place, { space }: Layout): boolean =>
  side !== null && space.ways.some(({ at, isDoor }) => isDoor && Math.abs(dot([at[0] - side.from[0], at[1] - side.from[1]], side.into)) < 0.02)

/** Along the main walls of the room, and not against a slanted one. */
export const isSquare = ({ rotation }: Place, { space }: Layout): boolean => {
  const turn = (((rotation - space.rotation) % 90) + 90) % 90
  return Math.min(turn, 90 - turn) < 3
}

/** To the nearest corner of other furniture, in metres. */
export const airAround = ({ solids }: Place, { space, places }: Layout): number => {
  const others = [...space.solids, ...places.flatMap((place) => place.solids)]
  return Math.min(Infinity, ...solids.flatMap((solid) => others.flatMap((other) =>
    [...other.map(([x, y]) => distance(x, y, solid)), ...solid.map(([x, y]) => distance(x, y, other))])))
}

/** From the wall to what faces it. */
export const depthAhead = ({ at, side }: Place, { space }: Layout): number => (side ? distanceTo(space.floor, [at[0] + side.into[0] * 0.05, at[1] + side.into[1] * 0.05], side.into) : 0)

/** One step for several sizes of the same thing, judged in the same way. */
export const pick = (gives: Step['gives'], options: ReadonlyArray<readonly [value: number, group: Option['group']]>, judge?: Judge, stands: Option['stands'] = 'wall'): Step =>
  ({ gives, options: options.map(([value, group]) => ({ group, stands, value, ...(judge && { judge }) })) })

/** Steps that make no sense without one of these: a washbasin alone is not a toilet room. */
export const onlyWith = (models: readonly Id[], steps: readonly Step[]): Step[] => steps.map((step) => ({
  ...step,
  options: step.options.map(({ judge, ...option }) => ({
    ...option,
    judge: (place, layout) => (models.some((model) => layout.space.models.has(model) || placeOfModel(layout, model)) ? (judge ? judge(place, layout) : 0) : null),
  })),
}))
