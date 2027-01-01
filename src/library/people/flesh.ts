import { loft, type Mesh, type Spot } from '../mesh'
import { add, cross, dot, less, place, unit, type Frame } from './space'

/** How finely a figure is made: flat sides around its parts, and whether it has every section. Coarse, because many people may stand in a building. */
export interface Detail { trunk: number; limb: number; hand: number; isPlain: boolean }
export const USUAL: Detail = { trunk: 10, limb: 8, hand: 5, isPlain: false }
/** For a figure that is more than one body. */
export const LIGHT: Detail = { trunk: 8, limb: 6, hand: 4, isPlain: true }
export const SMALL: Detail = { trunk: 7, limb: 5, hand: 4, isPlain: true }

/** Half the width and half the depth of a part, and how far it comes forward. */
export type Girth = readonly [wide: number, deep: number, ahead?: number]

/** Between an ellipse and a rectangle: clothes and bodies are neither. */
const SQUARE = 2 / 2.5

export function ring(at: Frame, [wide, deep, ahead = 0]: Girth, sides: number): Spot[] {
  const bulge = (value: number) => Math.sign(value) * Math.abs(value) ** SQUARE
  return Array.from({ length: sides }, (_, i) => {
    const angle = (2 * Math.PI * (i + (sides % 4 === 0 ? 0.5 : 0))) / sides
    return place(at, [wide * bulge(Math.cos(angle)), deep * bulge(Math.sin(angle)) - ahead, 0])
  })
}

/** The trunk, the head or a long coat, from the lowest section to the highest. */
export const trunk = (sections: ReadonlyArray<readonly [Frame, Girth]>, sides: number): Mesh =>
  loft(sections.map(([at, girth]) => ring(at, girth, sides)))

/** An arm, a leg or a handle along its joints. `across` tells which way its width goes at the start. A joint without girth is a tip. */
export function limb(joints: readonly Spot[], girths: readonly (Girth | null)[], across: Spot, sides: number): Mesh {
  const steps = joints.slice(1).map((joint, i) => unit(less(joint, joints[i]!)))
  let x = across
  return loft(joints.map((at, i) => {
    const [before, after] = [steps[i - 1] ?? steps[i]!, steps[i] ?? steps[i - 1]!]
    const z = unit(add(before, after))
    x = unit(add(x, z, -dot(x, z)))
    const girth = girths[i]
    return girth ? ring({ at, x, y: cross(z, x), z }, girth, sides) : [at]
  }))
}

/** From the wrist to the tips of the fingers, or to the knuckles of a fist. `palm` is the direction that the palm looks at. */
export function hand(wrist: Spot, fingers: Spot, palm: Spot, size: number, isFist: boolean, { hand: sides, isPlain }: Detail): Mesh {
  const z = unit(fingers)
  const y = unit(add(palm, z, -dot(palm, z)))
  const at = (along: number): Frame => ({ at: add(wrist, z, along * size), x: cross(y, z), y, z })
  const shape = isPlain ? [[-0.15, 0.14, 0.12], [isFist ? 0.5 : 0.9, 0.2, isFist ? 0.16 : 0.07]] : isFist ? [[-0.15, 0.13, 0.11], [0.25, 0.22, 0.16], [0.56, 0.18, 0.14]] : [[-0.15, 0.13, 0.11], [0.5, 0.23, 0.09], [1, 0.14, 0.06]]
  return loft(shape.map(([along = 0, wide = 0, deep = 0]) => ring(at(along), [wide * size, deep * size], sides)))
}

/** The sole of a shoe of length 1, seen from above, its heel at the top. */
const SOLE = [[0.1, 0], [-0.1, 0], [-0.17, -0.66], [-0.085, -1], [0.085, -1], [0.17, -0.66]] as const
/** The ankle stands this far from the heel. */
const HEEL = 0.24

/** A shoe around an ankle, whose sole is `tall` below it. */
export function shoe(at: Frame, length: number, tall: number, ankle: number, { isPlain }: Detail): Mesh {
  const level = (z: number, long: number) => SOLE.map(([x, y]): Spot => place(at, [x * length, (HEEL + y * long) * length, z]))
  const neck = SOLE.map(([x, y]): Spot => place(at, [Math.sign(x) * ankle * (y === -0.66 ? 1 : 0.6), ankle * (y === 0 ? 1.1 : y === -1 ? -1.1 : 0), 0]))
  return loft([level(-tall, 1), ...(isPlain ? [] : [level(-tall * 0.55, 0.985)]), neck])
}
