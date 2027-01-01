import type { Spot } from '../mesh'
import type { Body } from './builds'
import { bent, frame, place, type Frame, type Turn } from './space'

/** One for each side: first the side of -x, which is the right of the person, then the side of +x. */
export type Pair<T> = readonly [right: T, left: T]
const both = <T>(make: (side: -1 | 1) => T): Pair<T> => [make(-1), make(1)]

export interface Foot {
  /** The ankle. */
  at: Spot
  turn: Turn
  /** Where the knee points. */
  knee: Spot
}

export interface Reach {
  /** The wrist. */
  at: Spot
  /** Where the elbow points. */
  elbow: Spot
  fingers: Spot
  palm: Spot
  /** In a pocket or under an arm. */
  isHidden?: boolean
  /** Closed around something. */
  isFist?: boolean
}

/** The trunk, before the arms are placed. */
export interface Trunk {
  pelvis: Frame
  waist: Frame
  chest: Frame
  neck: Frame
  head: Frame
  shoulders: Pair<Spot>
}

/** How a person holds itself. */
export interface Pose {
  /** Between the hips. */
  at: Spot
  pelvis: Turn
  waist: Turn
  chest: Turn
  head: Turn
  feet: Pair<Foot>
  hands(trunk: Trunk): Pair<Reach>
}

export interface Leg { hip: Spot; knee: Spot; ankle: Spot; foot: Frame }
export interface Arm { shoulder: Spot; elbow: Spot; wrist: Spot; reach: Reach }

export interface Skeleton extends Trunk {
  legs: Pair<Leg>
  arms: Pair<Arm>
}

export function skeletonOf(body: Body, pose: Pose): Skeleton {
  const pelvis = frame(pose.at, pose.pelvis)
  const waist = frame(place(pelvis, [0, 0, body.waistUp]), pose.waist)
  const chest = frame(place(waist, [0, 0, body.chestUp - body.waistUp]), pose.chest)
  const neck = { ...chest, at: place(chest, [0, 0, body.neckUp - body.chestUp]) }
  const trunk: Trunk = {
    pelvis, waist, chest, neck, head: frame(neck.at, pose.head),
    shoulders: both((side) => place(chest, [side * body.shoulder, 0.004, body.shoulderUp - body.chestUp - 0.014 * body.height])),
  }
  const reaches = pose.hands(trunk)
  return {
    ...trunk,
    legs: both((side) => {
      const { at, turn, knee } = pose.feet[side === -1 ? 0 : 1]
      const hip = place(pelvis, [side * body.hipSide, 0, 0])
      const { joint, end } = bent(hip, at, body.thigh, body.shank, knee)
      return { hip, knee: joint, ankle: end, foot: frame(end, turn) }
    }),
    arms: both((side) => {
      const reach = reaches[side === -1 ? 0 : 1]
      const shoulder = trunk.shoulders[side === -1 ? 0 : 1]
      const { joint, end } = bent(shoulder, reach.at, body.upperArm, body.forearm, reach.elbow)
      return { shoulder, elbow: joint, wrist: end, reach }
    }),
  }
}
