import { join, loft, mirror, move, type Mesh, type Spot } from '../mesh'
import { box } from '../solids'
import type { Body } from './builds'
import { limb } from './flesh'
import type { Skeleton } from './skeleton'
import { add, place, type Frame } from './space'

const square = (girth: number) => [girth, girth] as const
const ACROSS: Spot = [1, 0, 0]

/** A walking stick under the right hand. */
export function stick({ arms: [{ wrist, reach }] }: Skeleton, hand: number): Mesh {
  const grip = add(wrist, reach.fingers, hand * 0.55)
  const at = (back: number, z: number): Spot => [grip[0], grip[1] + back, z]
  return join(
    limb([at(-0.01, 0), at(0, grip[2] - 0.03)], [square(0.009), square(0.011)], ACROSS, 4),
    limb([at(-0.05, grip[2] - 0.022), at(0.06, grip[2] - 0.03)], [square(0.014), square(0.012)], ACROSS, 4))
}

const BAG = { wide: 0.34, deep: 0.1, tall: 0.3 }

/** A bag that hangs from the left shoulder, its strap over it. */
export function shoulderBag(body: Body, { shoulders: [, shoulder], pelvis }: Skeleton): Mesh {
  const { wide, deep, tall } = BAG
  const x = Math.max(shoulder[0], pelvis.at[0] + body.hips[0] + 0.02) + 0.035
  const [y, z] = [0.05, pelvis.at[2] + 0.075]
  const at: Frame = { at: [x, y, z], x: [0, -1, 0], y: [1, 0, 0], z: [0, 0, 1] }
  const level = (up: number, by: number): Spot[] =>
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => place(at, [(a! * wide * by) / 2, (b! * deep * by) / 2, up]))
  const over = (along: number): Spot => [shoulder[0] - 0.03, shoulder[1] + along, shoulder[2] + body.arms * 0.98]
  return join(
    loft([level(-tall, 0.94), level(-tall * 0.5, 1), level(0, 0.86)]),
    limb([[x, y + wide * 0.32, z - 0.02], over(0.035), over(-0.03), [x, y - wide * 0.32, z - 0.02]], Array(4).fill([0.005, 0.014]), ACROSS, 4))
}

/** The sizes of a light wheelchair, in metres. Its seat is at `seat`. */
export const CHAIR = { seat: 0.5, back: 0.9, wide: 0.42, wheel: 0.3, apart: 0.255, axle: 0.04, step: 0.13 }
/** Flat sides of a wheel. */
const SPOKES = 14

/** A flat disc around an axle along x, thicker in its middle. */
const disc = (x: number, back: number, height: number, radius: number, thick: number, sides: number): Mesh => loft([
  [[x - thick, back, height]],
  Array.from({ length: sides }, (_, i): Spot => {
    const angle = (2 * Math.PI * i) / sides
    return [x, back + radius * Math.cos(angle), height + radius * Math.sin(angle)]
  }),
  [[x + thick, back, height]],
])

const CASTER = { radius: 0.065, back: -0.36, apart: 0.19 }

/** The dark parts and the light ones. */
export function wheelchair(): { dark: Mesh; light: Mesh } {
  const { seat, back, wide, apart, axle, step, wheel: radius } = CHAIR
  const tyre = disc(apart, axle, radius, radius, 0.008, SPOKES)
  const caster = disc(CASTER.apart, CASTER.back, CASTER.radius, CASTER.radius, 0.018, 6)
  const tube = (joints: Spot[]) => limb(joints, joints.map(() => square(0.012)), ACROSS, 3)
  const side = join(
    disc(apart, axle, radius, radius - 0.028, 0.02, SPOKES),
    tube([[wide / 2, 0.19, back - 0.04], [wide / 2, 0.15, seat - 0.05], [wide / 2, -0.3, seat - 0.05], [wide / 2 - 0.05, -0.43, step]]))
  return {
    dark: join(
      tyre, mirror(tyre), caster, mirror(caster),
      move(box(wide, 0.42, 0.05, seat - 0.06), 0, axle - 0.1), move(box(wide - 0.02, 0.03, back - seat - 0.05, seat + 0.05), 0, 0.185),
      move(box(wide - 0.1, 0.16, 0.015, step - 0.02), 0, -0.47)),
    light: join(side, mirror(side)),
  }
}
