import type { Display, SavedCamera } from './types'
import { FILL, GROUND } from './constants'

export type Spot3 = readonly [x: number, y: number, z: number]

/** Where the camera is: `distance` before `target`, looking along `yaw` (from +x) and `pitch` (above the horizon), in radians. */
export interface View {
  target: Spot3
  yaw: number
  pitch: number
  distance: number
  /** Vertical, in degrees. */
  field: number
}

export const RAD = Math.PI / 180

export const dot = (a: Spot3, b: Spot3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const along = (from: Spot3, direction: Spot3, by: number): Spot3 =>
  [from[0] + direction[0] * by, from[1] + direction[1] * by, from[2] + direction[2] * by]

export function axesOf({ yaw, pitch }: Pick<View, 'yaw' | 'pitch'>): { forward: Spot3; right: Spot3; up: Spot3 } {
  const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)]
  return { forward: [cp * cy, cp * sy, sp], right: [sy, -cy, 0], up: [-sp * cy, -sp * sy, cp] }
}

export const eyeOf = (view: View): Spot3 => along(view.target, axesOf(view).forward, -view.distance)

export const toCamera = (view: View): SavedCamera => ({ position: eyeOf(view), target: view.target, field: view.field })

export function fromCamera({ position, target, field }: SavedCamera): View {
  const [x, y, z] = [target[0] - position[0], target[1] - position[1], target[2] - position[2]]
  const flat = Math.hypot(x, y)
  return { target, field, distance: Math.hypot(flat, z), yaw: flat > 1e-9 ? Math.atan2(y, x) : Math.PI / 2, pitch: Math.atan2(z, flat) }
}

/** How far before the eye the flat ground comes into the picture, along the sight. Nothing nearer may be left out. */
export function groundDepth(view: View): number {
  const down = Math.cos(view.pitch) * Math.tan((view.field / 2) * RAD) - Math.sin(view.pitch)
  return down > 0 ? (eyeOf(view)[2] - GROUND) / down : Infinity
}

/** A level cut lies this much lower, or it would flicker on the floor or the ceiling that it just touches. */
const BELOW = 0.0005

/** What lies on the side of a plane where x·p > w is hidden. `middle` is the centre of the building, from which an upright cut is placed. */
export type CutPlane = readonly [x: number, y: number, z: number, w: number]

export function planeOf(cut: NonNullable<Display['cut']>, middle: Spot3): CutPlane {
  if (cut.kind === 'horizontal') return [0, 0, 1, cut.height - BELOW]
  const [x, y] = [Math.cos(cut.angle * RAD), Math.sin(cut.angle * RAD)]
  return [x, y, 0, middle[0] * x + middle[1] * y + cut.offset]
}

/** Straight down would lose which side is up on the screen. */
export const STEEPEST = 89.95 * RAD

/** The nearest view in a given direction that shows every point, centred, whatever the shape of the screen. */
export function fit(points: readonly Spot3[], yaw: number, pitch: number, field: number, aspect: number): View {
  const { forward, right, up } = axesOf({ yaw, pitch })
  const tall = Math.tan((field / 2) * RAD) * FILL
  const wide = tall * aspect
  let [east, west, north, south, near, far] = [-Infinity, -Infinity, -Infinity, -Infinity, Infinity, -Infinity]
  for (const point of points) {
    const [x, y, z] = [dot(point, right), dot(point, up), dot(point, forward)]
    east = Math.max(east, x - wide * z)
    west = Math.max(west, -x - wide * z)
    north = Math.max(north, y - tall * z)
    south = Math.max(south, -y - tall * z)
    near = Math.min(near, z)
    far = Math.max(far, z)
  }
  const depth = Math.min(-(east + west) / (2 * wide), -(north + south) / (2 * tall))
  let [x, y] = [(east - west) / 2, (north - south) / 2]
  // The side with room to spare is centred for the depth that the other side imposes.
  for (let i = 0; i < 4; i++) {
    let [e, w, n, s] = [-Infinity, -Infinity, -Infinity, -Infinity]
    for (const point of points) {
      const z = dot(point, forward) - depth
      const [h, v] = [(dot(point, right) - x) / z, (dot(point, up) - y) / z]
      ;[e, w, n, s] = [Math.max(e, h), Math.max(w, -h), Math.max(n, v), Math.max(s, -v)]
    }
    x += ((e - w) / 2) * (near - depth)
    y += ((n - s) / 2) * (near - depth)
  }
  const eye: Spot3 = [0, 1, 2].map((i) => right[i]! * x + up[i]! * y + forward[i]! * depth) as unknown as Spot3
  const distance = (near + far) / 2 - depth
  return { target: along(eye, forward, distance), yaw, pitch, distance, field }
}

/** Seen by someone whose eyes are at `height` over the ground there: as near as the building allows, looking up as little as possible. */
export function fitFromGround(points: readonly Spot3[], yaw: number, height: (x: number, y: number) => number, field: number, aspect: number): View {
  const middle = fit(points, yaw, 0, field, aspect)
  const { forward } = axesOf(middle)
  const near = Math.min(...points.map((point) => dot(point, forward)))
  const centre = dot(middle.target, forward)
  const at = (gap: number): View => {
    const [x, y] = along(middle.target, forward, near - gap - centre)
    const eye: Spot3 = [x, y, height(x, y)]
    const angles = points.map((point) => Math.atan2(point[2] - eye[2], dot(point, forward) - dot(eye, forward)))
    const pitch = (Math.max(...angles) + Math.min(...angles)) / 2
    const distance = (centre - dot(eye, forward)) / Math.cos(pitch)
    return { target: along(eye, axesOf({ yaw, pitch }).forward, distance), yaw, pitch, distance, field }
  }
  let [close, away] = [0.5, middle.distance * 6]
  for (let i = 0; i < 40; i++) {
    const gap = (close + away) / 2
    if (shows(at(gap), points, aspect)) away = gap
    else close = gap
  }
  return at(away)
}

/** Whether every point is inside the framed part of the picture. */
export function shows(view: View, points: readonly Spot3[], aspect: number, fill = FILL): boolean {
  const { forward, right, up } = axesOf(view)
  const eye = eyeOf(view)
  const tall = Math.tan((view.field / 2) * RAD) * (fill + 1e-6)
  return points.every((point) => {
    const from: Spot3 = [point[0] - eye[0], point[1] - eye[1], point[2] - eye[2]]
    const depth = dot(from, forward)
    return depth > 0 && Math.abs(dot(from, up)) <= tall * depth && Math.abs(dot(from, right)) <= tall * aspect * depth
  })
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t

/** The shorter way around. */
export const turnTo = (from: number, to: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from))

export function between(a: View, b: View, t: number): View {
  const e = t * t * t * (t * (t * 6 - 15) + 10)
  return {
    target: [mix(a.target[0], b.target[0], e), mix(a.target[1], b.target[1], e), mix(a.target[2], b.target[2], e)],
    yaw: mix(a.yaw, turnTo(a.yaw, b.yaw), e),
    pitch: mix(a.pitch, b.pitch, e),
    // The size on the screen changes evenly, also when the field of view changes.
    distance: Math.exp(mix(Math.log(a.distance * lens(a)), Math.log(b.distance * lens(b)), e)) / lens({ field: mix(a.field, b.field, e) }),
    field: mix(a.field, b.field, e),
  }
}

const lens = ({ field }: Pick<View, 'field'>) => Math.tan((field / 2) * RAD)

/** What counts as whole once the picture has another shape: with a little air, when a hand had moved the building. */
const AIR = 0.94

/**
 * A view made for a picture `from` times as wide as high, for one that is `to` times: the same side of the building, as large in the picture as before.
 * What was whole stays whole.
 */
export function reshaped(view: View, points: readonly Spot3[], from: number, to: number): View {
  const [before, after] = [from, to].map((aspect) => fit(points, view.yaw, view.pitch, view.field, aspect)) as [View, View]
  const same = { ...view, distance: view.distance * (after.distance / before.distance) }
  if (!shows(view, points, from, 1) || shows(same, points, to, AIR)) return same
  // No further towards the middle than needed.
  let [cut, whole] = [0, 1]
  for (let i = 0; i < 12; i++) {
    const t = (cut + whole) / 2
    if (shows(between(same, after, t), points, to, AIR)) whole = t
    else cut = t
  }
  return between(same, after, whole)
}
