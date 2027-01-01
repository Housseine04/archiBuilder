import type { Girth } from './flesh'

/** The sizes of a body, in metres. */
export interface Body {
  height: number
  head: number
  neck: number
  /** Height of the hips above the floor, upright. */
  hip: number
  thigh: number
  shank: number
  ankle: number
  upperArm: number
  forearm: number
  hand: number
  foot: number
  /** From the middle to the joint of an arm, and of a leg. */
  shoulder: number
  hipSide: number
  /** Up from the hips: waist, chest, shoulders and base of the neck. */
  waistUp: number
  chestUp: number
  shoulderUp: number
  neckUp: number
  /** Around the trunk. */
  hips: Girth
  waist: Girth
  chest: Girth
  shoulders: Girth
  /** Around the limbs. */
  thighs: number
  knees: number
  arms: number
  wrists: number
}

/** In parts of the height, for what differs from one person to another. */
interface Shape {
  head: number
  shoulder: number
  hips: Girth
  waist: Girth
  chest: Girth
  /** How thick the limbs are: 1 for most people. */
  limbs: number
  /** The legs of a child are short for its height. */
  legs?: number
}

function body(height: number, { head, shoulder, hips, waist, chest, limbs, legs = 1 }: Shape): Body {
  const h = (part: number) => part * height
  const girth = ([wide, deep, ahead = 0]: Girth): Girth => [h(wide), h(deep), h(ahead)]
  // What the legs and the head leave for the trunk, from the hips to the base of the neck.
  const hip = 0.52 * legs
  const trunk = 1 - hip - 1.19 * head
  return {
    height, head: h(head), neck: h(0.0285) * (0.6 + 0.4 * limbs) * (head / 0.128),
    hip: h(hip), thigh: h(0.241 * legs), shank: h(0.241 * legs), ankle: h(0.04),
    upperArm: h(0.168), forearm: h(0.142), hand: h(0.103), foot: h(0.155),
    shoulder: h(shoulder), hipSide: h(0.05),
    waistUp: h(trunk * 0.31), chestUp: h(trunk * 0.63), shoulderUp: h(trunk * 0.89), neckUp: h(trunk),
    hips: girth(hips), waist: girth(waist), chest: girth(chest), shoulders: [h(shoulder - 0.004), h(0.04)],
    thighs: h(0.05) * limbs, knees: h(0.035) * limbs, arms: h(0.0285) * limbs, wrists: h(0.018) * (0.5 + 0.5 * limbs),
  }
}

export const BUILDS = {
  'woman': { name: 'Femme, fine', body: body(1.68, { head: 0.129, shoulder: 0.097, hips: [0.098, 0.067], waist: [0.073, 0.053], chest: [0.087, 0.065, 0.005], limbs: 0.94 }) },
  'woman-full': { name: 'Femme, ronde', body: body(1.64, { head: 0.132, shoulder: 0.102, hips: [0.118, 0.085], waist: [0.1, 0.077, 0.004], chest: [0.103, 0.083, 0.009], limbs: 1.2 }) },
  'man': { name: 'Homme, fin', body: body(1.8, { head: 0.125, shoulder: 0.107, hips: [0.094, 0.064], waist: [0.083, 0.059], chest: [0.097, 0.066], limbs: 1 }) },
  'man-broad': { name: 'Homme, large', body: body(1.77, { head: 0.128, shoulder: 0.117, hips: [0.108, 0.08], waist: [0.108, 0.086, 0.012], chest: [0.112, 0.082, 0.004], limbs: 1.2 }) },
  'older-woman': { name: 'Femme', body: body(1.6, { head: 0.134, shoulder: 0.098, hips: [0.107, 0.077], waist: [0.09, 0.07, 0.004], chest: [0.092, 0.07, 0.004], limbs: 0.98 }) },
  'older-man': { name: 'Homme', body: body(1.73, { head: 0.13, shoulder: 0.106, hips: [0.098, 0.071], waist: [0.096, 0.073, 0.008], chest: [0.098, 0.07], limbs: 0.96 }) },
  'child-4': { name: 'Quatre ans', body: body(1.03, { head: 0.178, shoulder: 0.098, hips: [0.1, 0.076], waist: [0.094, 0.076, 0.008], chest: [0.095, 0.072], limbs: 1.14, legs: 0.86 }) },
  'child-7': { name: 'Sept ans', body: body(1.23, { head: 0.158, shoulder: 0.096, hips: [0.092, 0.067], waist: [0.083, 0.063, 0.003], chest: [0.089, 0.064], limbs: 1.0, legs: 0.93 }) },
  'child-10': { name: 'Dix ans', body: body(1.4, { head: 0.144, shoulder: 0.096, hips: [0.089, 0.062], waist: [0.077, 0.055], chest: [0.087, 0.061], limbs: 0.94, legs: 0.97 }) },
} as const satisfies Record<string, { name: string; body: Body }>

export type BuildId = keyof typeof BUILDS
export const bodyOf = (build: BuildId): Body => BUILDS[build].body
