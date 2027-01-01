import type { Mesh, Spot } from '../mesh'
import { add, dot, less, mix, place, unit, type Frame } from './space'
import type { Body } from './builds'
import { hand, limb, shoe, trunk, type Detail, type Girth } from './flesh'
import type { Arm, Leg, Skeleton } from './skeleton'

const wider = ([wide, deep, ahead = 0]: Girth, by: number): Girth => [wide + by, deep + by, ahead]
const evenly = (girth: number): Girth => [girth, girth]
const along = (frame: Frame, up: number): Frame => ({ ...frame, at: place(frame, [0, 0, up]) })

/** From the waist to the collar. */
function bust(body: Body, { waist, chest, neck }: Skeleton, loose: number): Array<readonly [Frame, Girth]> {
  return [
    [waist, wider(body.waist, loose)],
    [chest, wider(body.chest, loose)],
    [along(chest, body.shoulderUp - body.chestUp), body.shoulders],
    [along(neck, -0.007 * body.height), [body.neck * 1.35, body.neck * 1.3]],
  ]
}

/** The section of a top at some distance below the hips: as wide as the body, and as the legs where they move away from it. */
function hemOf(body: Body, { pelvis, legs }: Skeleton, down: number, loose: number): readonly [Frame, Girth] {
  const inside = (spot: Spot): Spot => { const way = less(spot, pelvis.at); return [dot(way, pelvis.x), dot(way, pelvis.y), dot(way, pelvis.z)] }
  const around = legs.map(({ hip, knee, ankle }) => {
    const [a, b, c] = [hip, knee, ankle].map(inside) as [Spot, Spot, Spot]
    const onThigh = (a[2] + down) / Math.max(a[2] - b[2], 1e-3)
    const at = onThigh <= 1 ? mix(a, b, Math.max(0, onThigh)) : mix(b, c, Math.min(1, (b[2] + down) / Math.max(b[2] - c[2], 1e-3)))
    const rest = Math.min(1, Math.max(0, onThigh))
    return { at, wide: (body.hips[0] - body.hipSide) * (1 - rest) + body.knees * 1.2 * rest, deep: body.hips[1] * 0.85 * (1 - rest) + body.knees * 1.2 * rest }
  })
  const [low, high] = [Math.min(...around.map(({ at, deep }) => at[1] - deep)), Math.max(...around.map(({ at, deep }) => at[1] + deep))]
  // One leg in front and the other one behind are in two corners of the section, which is round.
  const parted = 1 + Math.min(0.2, Math.abs(around[0]!.at[1] - around[1]!.at[1]) * 0.7)
  const wide = Math.max(...around.map(({ at, wide }) => Math.abs(at[0]) + wide)) * parted
  return [
    { ...pelvis, at: place(pelvis, [0, (low + high) / 2, -down]) },
    wider([Math.max(wide, body.hips[0] * 0.97), Math.max(((high - low) / 2) * parted, body.hips[1] * 0.97)], loose + 0.006),
  ]
}

/** What covers the trunk. Each hem is a distance below the hips, the lowest first: one for a jumper, two for a coat or a dress. */
export const top = (body: Body, skeleton: Skeleton, hems: readonly number[], loose: number, { trunk: sides }: Detail): Mesh =>
  trunk([...hems.map((down) => hemOf(body, skeleton, down, loose)), ...bust(body, skeleton, loose)], sides)

/** What covers the trunk of someone who sits: it ends on the thighs. */
export const seatedTop = (body: Body, skeleton: Skeleton, loose: number, { trunk: sides }: Detail): Mesh =>
  trunk([[along(skeleton.pelvis, -0.022 * body.height), wider(body.hips, loose + 0.008)], ...bust(body, skeleton, loose)], sides)

const ACROSS: Spot = [1, 0, 0]
/** A limb that is straighter than this needs a single section at its joint. */
const STRAIGHT = Math.cos((35 * Math.PI) / 180)

/** The sections around a knee or an elbow: one, or two where it bends. */
function jointOf(from: Spot, joint: Spot, to: Spot, girth: Girth): Array<readonly [Spot, Girth]> {
  if (dot(unit(less(joint, from)), unit(less(to, joint))) > STRAIGHT) return [[joint, girth]]
  return [[mix(joint, from, 0.11), girth], [mix(joint, to, 0.15), [girth[0] * 0.95, girth[1] * 0.95]]]
}

const shaped = (sections: ReadonlyArray<readonly [Spot, Girth | null]>, across: Spot, sides: number) =>
  limb(sections.map(([at]) => at), sections.map(([, girth]) => girth), across, sides)

export const sits = ({ thigh }: Body, hip: Spot, knee: Spot): boolean => hip[2] - knee[2] < thigh / 2

/** `from` is where it starts on the thigh, for what a coat leaves to be seen. */
export function trouserLeg(body: Body, { hip, knee, ankle }: Leg, ease: number, { limb: sides, isPlain }: Detail, from = 0): Mesh {
  const isSeated = sits(body, hip, knee)
  // Its top stays inside what covers the hips. On a seat, it goes further back.
  const start: Girth = from > 0 ? evenly(body.knees * 1.12 + ease) : [(body.hips[0] - body.hipSide) * (isSeated ? 0.8 : 0.82), body.hips[1] * (isSeated ? 0.64 : 0.78)]
  return shaped([
    [mix(hip, knee, from > 0 ? from : isSeated ? -0.16 : 0.06), start],
    ...(isPlain && !isSeated ? [] : jointOf(hip, knee, ankle, evenly(body.knees * 1.15 + ease))),
    [mix(ankle, knee, -0.04), evenly(body.knees * 0.9 + ease)],
  ], ACROSS, sides)
}

/** From the knee to the foot, under a dress. */
export const shin = (body: Body, { knee, ankle }: Leg, { limb: sides }: Detail): Mesh =>
  shaped([[mix(knee, ankle, -0.05), evenly(body.knees * 0.85)], [mix(knee, ankle, 0.35), evenly(body.knees * 0.84)], [mix(ankle, knee, -0.06), evenly(body.knees * 0.5)]], ACROSS, sides)

/** It starts inside the shoulder, so that the line of the neck goes on along the arm. */
export function sleeve(body: Body, { shoulder, elbow, wrist }: Arm, { x, z }: Frame, side: -1 | 1, ease: number, { limb: sides, isPlain }: Detail): Mesh {
  const r = (girth: number) => evenly(body.arms * girth + ease)
  const inside = (inward: number, up: number) => add(add(shoulder, x, -side * body.arms * inward), z, body.arms * up)
  return shaped([
    [inside(2, -0.2), null], [inside(0.5, -0.25), r(0.98)], ...(isPlain ? [] : [[mix(shoulder, elbow, 0.22), r(1.05)] as const]),
    ...jointOf(shoulder, elbow, wrist, r(0.9)),
    [wrist, evenly(body.wrists * 1.25 + ease)],
  ], [0, 1, 0], sides)
}

export const handOf = (body: Body, { wrist, reach }: Arm, detail: Detail): Mesh => hand(wrist, reach.fingers, reach.palm, body.hand, reach.isFist ?? false, detail)

export const shoeOf = (body: Body, { foot }: Leg, detail: Detail): Mesh => shoe(foot, body.foot, body.ankle, body.knees * 0.72, detail)

