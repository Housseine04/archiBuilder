import type { Spot } from '../mesh'
import type { Body } from './builds'
import { add, place } from './space'
import type { Foot, Pose, Reach, Trunk } from './skeleton'

const AHEAD: Spot = [0, -1, 0]
type Side = -1 | 1
const shoulderOf = ({ shoulders }: Trunk, side: Side) => shoulders[side === -1 ? 0 : 1]

/** A foot flat on the floor, its toes turned outwards by some degrees. */
const flat = (body: Body, side: Side, x: number, y: number, out: number): Foot =>
  ({ at: [x * body.height, y * body.height, body.ankle], turn: [0, 0, side * out], knee: [side * out * 0.012, -1, 0] })

/** An arm that hangs. `ahead` and `aside` are how far the hand goes, in parts of the arm. */
function hanging(body: Body, trunk: Trunk, side: Side, ahead: number, aside = 0.1): Reach {
  const arm = body.upperArm + body.forearm
  const down = Math.sqrt(0.965 - ahead ** 2 - aside ** 2)
  const at = add(shoulderOf(trunk, side), [side * aside * arm, -ahead * arm, -down * arm])
  return { at, elbow: [side * 0.25, 1, 0], fingers: [0, -0.18 - ahead * 0.6, -1], palm: [-side, 0.1, 0] }
}

/** A hand in the pocket of the trousers. */
const pocketed = (body: Body, { pelvis }: Trunk, side: Side): Reach =>
  ({ at: place(pelvis, [side * (body.hips[0] + 0.004), -0.03 * body.height, -0.02 * body.height]), elbow: [side * 0.8, 1, 0], fingers: [-side * 0.1, -0.35, -1], palm: [-side, 0, 0], isHidden: true })

const upright = (body: Body, x = 0, sunk = 0.004): Spot => [x * body.height, 0, body.hip * (1 - sunk)]

// ---------------------------------------------------------------- on one's feet

/** The weight on one leg, a hand in a pocket. */
export const standing = (body: Body): Pose => ({
  at: upright(body, 0.014), pelvis: [0, 3, 3], waist: [-1, -1], chest: [3, -2, -3], head: [4, 0, -12],
  feet: [flat(body, -1, -0.075, -0.045, 20), flat(body, 1, 0.046, 0.012, 9)],
  hands: (trunk) => [hanging(body, trunk, -1, 0.06), pocketed(body, trunk, 1)],
})

/** One hand explains, the other one rests. */
export const talking = (body: Body): Pose => ({
  at: upright(body, -0.012), pelvis: [0, -3, -4], waist: [0, 1], chest: [3, 2, 4], head: [2, -3, 8],
  feet: [flat(body, -1, -0.045, 0.01, 8), flat(body, 1, 0.07, -0.03, 20)],
  hands: (trunk) => [
    { at: add(shoulderOf(trunk, -1), [0.012 * body.height, -0.15 * body.height, -0.11 * body.height]), elbow: [-0.16, 0.3, -1], fingers: [0.15, -1, 0.45], palm: [0.8, 0.1, 0.7] },
    hanging(body, trunk, 1, 0.12, 0.12),
  ],
})

/** The right foot arrives on its heel, the left one leaves on its toes. */
export const walking = (body: Body): Pose => ({
  at: upright(body, 0, 0.026), pelvis: [2, 0, 5], waist: [2], chest: [4, 0, -5], head: [3],
  feet: [
    { at: [-0.032 * body.height, -0.175 * body.height, body.ankle * 1.2], turn: [-14], knee: AHEAD },
    { at: [0.034 * body.height, 0.175 * body.height, body.ankle * 2], turn: [30], knee: AHEAD },
  ],
  hands: (trunk) => [hanging(body, trunk, -1, -0.34, 0.08), hanging(body, trunk, 1, 0.42, 0.04)],
})

/** The back against a wall, the arms and the feet crossed. */
export const leaning = (body: Body): Pose => ({
  at: [0, 0, body.hip * 0.985], pelvis: [-9], waist: [-4], chest: [1], head: [7, 0, 14],
  feet: [flat(body, -1, -0.012, -0.125, 4), { at: [-0.055 * body.height, -0.175 * body.height, body.ankle * 1.02], turn: [3, 0, -12], knee: [-0.1, -1, 0] }],
  hands: (trunk) => {
    const before = (x: number, up: number, ahead: number): Spot => place(trunk.chest, [x * body.height, -body.chest[1] - ahead * body.height, up * body.height])
    return [
      { at: before(0.066, -0.024, -0.03), elbow: [-0.25, 0.1, -1], fingers: [1, 0.2, 0.15], palm: [0, 1, 0], isHidden: true },
      { at: before(-0.045, -0.022, 0.04), elbow: [0.25, 0.1, -1], fingers: [-1, 0.35, 0.3], palm: [0, 1, 0] },
    ]
  },
})

/** A little bent, one hand on a stick. */
export const withStick = (body: Body): Pose => ({
  at: upright(body, 0, 0.012), pelvis: [3], waist: [9], chest: [15], head: [7, 0, -6],
  feet: [flat(body, -1, -0.06, -0.03, 12), flat(body, 1, 0.055, 0.03, 10)],
  hands: (trunk) => [
    { at: [-0.135 * body.height, -0.15 * body.height, 0.5 * body.height], elbow: [-0.5, 1, 0], fingers: [0.05, -1, -0.5], palm: [0, 0.3, -1], isFist: true },
    hanging(body, trunk, 1, 0.06, 0.1),
  ],
})

// ---------------------------------------------------------------- on a seat

/** Height of a seat from the floor, and how far the back of the person is from the middle of the figure. */
const onSeat = (body: Body, seat: number, y: number): Spot => [0, y, seat + body.thighs * 0.95]

/** Both feet on the floor, in front of a seat. `x` and `ahead` are where the ankles are from the knees. */
const sole = (body: Body, side: Side, [, y]: Spot, x: number, ahead: number, out = 8): Foot => ({
  at: [side * x * body.height, y - body.thigh - ahead * body.height, body.ankle], turn: [0, 0, side * out], knee: [side * 0.08, -1, 1.5],
})

/** Upright on a chair, the hands on the thighs. */
export const seated = (body: Body, seat: number): Pose => {
  const at = onSeat(body, seat, 0)
  const onThigh = (side: Side): Spot => [side * 0.055 * body.height, at[1] - body.thigh * 0.72, at[2] + body.thighs * 1.05]
  return {
    at, pelvis: [-3], waist: [1], chest: [3], head: [3, 0, 10],
    feet: [sole(body, -1, at, 0.058, -0.03), sole(body, 1, at, 0.05, 0.03)],
    hands: () => [
      { at: onThigh(-1), elbow: [-0.5, 1, -0.3], fingers: [0.2, -1, -0.12], palm: [0, 0, -1] },
      { at: onThigh(1), elbow: [0.5, 1, -0.3], fingers: [-0.35, -1, -0.12], palm: [0, 0, -1] },
    ],
  }
}

/** Deep in a sofa, one leg over the other. */
export const lounging = (body: Body, seat: number): Pose => {
  const at = onSeat(body, seat, 0)
  return {
    at, pelvis: [-16], waist: [-13], chest: [-6], head: [4, 0, -14],
    feet: [
      sole(body, -1, at, 0.05, 0.02, 4),
      { at: [-0.075 * body.height, at[1] - body.thigh - 0.085 * body.height, seat - 0.085 * body.height], turn: [22, 0, -14], knee: [-0.15, -0.6, 2] },
    ],
    hands: (trunk) => [
      { at: [-0.16 * body.height, at[1] - 0.1 * body.height, at[2] + 0.0 * body.height], elbow: [-1, 0.6, 0], fingers: [0, -1, -0.15], palm: [0, 0, -1] },
      { at: [0.015 * body.height, at[1] - body.thigh * 0.62, at[2] + body.thighs * 2.2], elbow: add([1, 0.3, -0.4], trunk.chest.x, 0), fingers: [-0.5, -1, -0.25], palm: [0, 0, -1] },
    ],
  }
}

/** Bent over a table, the forearms on it. `table` is the height of its top. */
export const atTable = (body: Body, seat: number, table: number): Pose => {
  const at = onSeat(body, seat, 0)
  const on = (x: number, y: number): Spot => [x * body.height, at[1] - y * body.height, table + body.wrists * 1.5]
  return {
    at, pelvis: [4], waist: [9], chest: [12], head: [3, 0, 12],
    feet: [sole(body, -1, at, 0.055, -0.05), sole(body, 1, at, 0.05, 0.0)],
    hands: () => [
      { at: on(-0.035, 0.27), elbow: [-1, 0.3, -0.5], fingers: [0.9, -0.5, 0], palm: [0, 0, -1] },
      { at: on(0.06, 0.24), elbow: [1, 0.3, -0.5], fingers: [-0.9, -0.45, 0], palm: [0, 0, -1] },
    ],
  }
}

// ---------------------------------------------------------------- more than a body

/** A short step, a hand on the strap of a bag on the left shoulder. */
export const strolling = (body: Body): Pose => ({
  at: upright(body, 0, 0.01), pelvis: [0, 0, 3], waist: [1], chest: [2, -2, -3], head: [3, 0, 10],
  feet: [
    { at: [-0.034 * body.height, 0.095 * body.height, body.ankle * 1.35], turn: [14, 0, -6], knee: AHEAD },
    flat(body, 1, 0.034, -0.095, 6),
  ],
  hands: (trunk) => [
    hanging(body, trunk, -1, 0.2, 0.08),
    { at: add(shoulderOf(trunk, 1), [0.006 * body.height, -0.075 * body.height, -0.1 * body.height]), elbow: [0.2, 0.5, -1], fingers: [-0.45, 0.3, 1], palm: [-0.3, 1, 0], isFist: true },
  ],
})

/** A light step, the arms away from the body. */
export const skipping = (body: Body): Pose => ({
  at: upright(body, 0, 0.02), pelvis: [0, 0, -5], waist: [2], chest: [3, 2, 6], head: [-7, 3, 10],
  feet: [
    { at: [-0.05 * body.height, 0.12 * body.height, body.ankle * 1.9], turn: [26, 0, -8], knee: AHEAD },
    flat(body, 1, 0.045, -0.1, 8),
  ],
  hands: (trunk) => [hanging(body, trunk, -1, 0.36, 0.24), hanging(body, trunk, 1, -0.24, 0.3)],
})

/** An adult and a child on its left. Their hands meet between them. */
export function handInHand(adult: Body, child: Body): { adult: Pose; child: Pose } {
  const [a, c] = [-0.2, 0.41]
  const meeting: Spot = [0.07, -0.05, 0.79]
  return {
    adult: {
      at: [a, 0, adult.hip * 0.995], pelvis: [0, -2], waist: [1, 1], chest: [3, 1], head: [9, 4, 18],
      feet: [{ ...flat(adult, -1, 0, 0.02, 12), at: [a - 0.095, 0.03, adult.ankle] }, { ...flat(adult, 1, 0, 0, 8), at: [a + 0.08, -0.05, adult.ankle] }],
      hands: (trunk) => [pocketed(adult, trunk, -1), { at: add(meeting, [-0.02, 0, 0.05]), elbow: [0.6, 1, 0], fingers: [0.35, -0.1, -1], palm: [-1, 0, 0], isFist: true }],
    },
    child: {
      at: [c, 0, child.hip * 0.99], pelvis: [0, -3], waist: [0, 1], chest: [1, 2], head: [-14, 2, -12],
      feet: [{ ...flat(child, -1, 0, 0, 8), at: [c - 0.055, -0.03, child.ankle] }, { ...flat(child, 1, 0, 0, 12), at: [c + 0.06, 0.02, child.ankle] }],
      hands: (trunk) => [{ at: add(meeting, [0.03, 0, -0.005]), elbow: [0, 0.6, -1], fingers: [-1, 0, 0.3], palm: [0, 0, 1], isHidden: true }, hanging(child, trunk, 1, 0.1, 0.3)],
    },
  }
}

/** In a wheelchair, the hands on the thighs and the feet on the step. */
export function rolling(body: Body, { seat, step }: { seat: number; step: number }): Pose {
  const pose = seated(body, seat)
  const at: Spot = [0, 0, pose.at[2]]
  const foot = (side: Side): Foot => ({ at: [side * 0.085, -0.43, step + body.ankle], turn: [0, 0, side * 5], knee: [side * 0.1, -1, 2] })
  return { ...pose, at, pelvis: [-2], waist: [0], chest: [3], head: [2, 0, -12], feet: [foot(-1), foot(1)] }
}
