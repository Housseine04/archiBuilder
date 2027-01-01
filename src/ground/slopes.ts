import type { Point } from '../core/types'
import { region } from '../draw/region'
import { contains, signedArea, type Polygon } from '../plan/polygon'
import { heightOn } from './plane'
import { spanIn } from './surface'
import type { Place, Plane } from './types'

/** Two sides that turn less than this, in radians, go on in one line. */
export const BEND = Math.PI / 6
/** Further than any slope, in metres. */
const REACH = 10_000
/** Less than this is nothing, in metres and in square metres. */
const SAME = 1e-6

export interface Floor {
  polygon: Polygon
  bottom: Plane
}

/** What holds a side, once its values are known. */
export interface Hold {
  /** Of the retaining wall, or 0. */
  thickness: number
  /** In degrees from the horizontal. Null: cut upright. */
  slope: number | null
}

/** One side of the bottom, retaining walls included, anticlockwise around it: the ground is on its right. */
export interface Rim {
  from: Place
  to: Place
  hold: Hold
}

interface Edge {
  from: Point
  to: Point
  along: Point
  out: Point
  hold: Hold
  /** The distance in front of the side, on the side of the ground. */
  front: Plane
  /** Null for an upright side. */
  slope: Plane | null
}

/** Where a slope stops at one end of its side. It is where all of these are positive. */
interface End {
  limits: Plane[]
  /** The upright sides that it runs along. */
  beside: Edge[]
  /** An upright side that turns towards the slope, which fills the corner between the two. */
  facing: Edge | null
}

/**
 * The slopes that rise from the sides of a bottom, up to a height. Two that turn a corner share the line where their planes cross,
 * and a retaining wall beside a slope goes on along it, as the earth there stands upright too. Where an upright side goes on into a
 * slope with no more than a slight bend, the slope starts square to it, so that the earth in front of that side stays.
 */
export function slopesOf(rims: readonly Rim[], sky: number): { floors: Floor[]; walls: Floor[] } {
  const sides = rims.filter(({ from, to }) => Math.hypot(to[0] - from[0], to[1] - from[1]) > SAME).map(edgeOf)
  const found: { floors: Floor[]; walls: Floor[] } = { floors: [], walls: [] }
  sides.forEach((side, i) => {
    const { slope } = side
    if (!slope) return
    const [first, last] = [endOf(sides, i, -1), endOf(sides, i, 1)]
    const part = (planes: readonly Plane[]) => {
      const ring = [...planes, less([0, 0, sky], slope)].reduce(clipped, wideStrip(side)).map((at) =>
        [side.from, side.to].find((end) => Math.hypot(at[0] - end[0], at[1] - end[1]) < SAME) ?? at)
      return seenFrom(side, sides, ring).map((polygon): Floor => ({ polygon, bottom: slope }))
    }
    const limits = [...first.limits, ...last.limits]
    found.floors.push(...part(limits))
    for (const [end, other] of [[first, last], [last, first]] as const) {
      if (end.facing) found.floors.push(...part([...end.limits.map(negative), ...other.limits, end.facing.front, farEndOf(sides, end.facing, end === last ? 1 : -1)]))
      for (const wall of end.beside) {
        const [a, b, c] = wall.front
        if (wall.hold.thickness > 0) found.walls.push(...part([...limits, [a, b, c + wall.hold.thickness]]))
      }
    }
  })
  return found
}

function edgeOf({ from, to, hold }: Rim): Edge {
  const [[ax, ay, az], [bx, by, bz]] = [from, to]
  const length = Math.hypot(bx - ax, by - ay)
  const along: Point = [(bx - ax) / length, (by - ay) / length]
  const out: Point = [along[1], -along[0]]
  const rise = hold.slope === null ? 0 : Math.tan((hold.slope * Math.PI) / 180)
  const gain = (bz - az) / length
  const [a, b] = [along[0] * gain + out[0] * rise, along[1] * gain + out[1] * rise]
  return { from: [ax, ay], to: [bx, by], along, out, hold, front: past([ax, ay], out), slope: hold.slope === null ? null : [a, b, az - a * ax - b * ay] }
}

/** What ends the slope of a side, before it (-1) or after it (1): every side that the outline turns to without a dent in between. */
function endOf(sides: readonly Edge[], i: number, step: 1 | -1): End {
  const side = sides[i]!
  const corner = step > 0 ? side.to : side.from
  const square = (along: Point) => past(corner, [-step * along[0], -step * along[1]])
  const end: End = { limits: [], beside: [], facing: null }
  let near = side
  let total = 0
  for (let k = 1; k < sides.length; k++) {
    const next = sides.at((i + step * k) % sides.length)!
    const turn = step * turnFrom(near, next)
    const isBend = Math.abs(turn) < BEND
    total += turn
    if (k === 1) {
      if (isBend && !next.slope) return { ...end, limits: [square(next.along)] }
      if (turn <= 0 || total > Math.PI - 0.01) return { ...end, limits: [square(side.along)], facing: !next.slope && turn < 0 && turn > -Math.PI / 2 ? next : null }
      if (isBend) end.limits.push(square(unit([side.along[0] + next.along[0], side.along[1] + next.along[1]])))
    } else if (turn <= 0 || total > Math.PI - 0.01) return end
    if (isBend && !isHeldAs(near, next)) return end
    if (total >= BEND && next.slope) end.limits.push(less(side.slope!, next.slope))
    else if (total >= BEND) {
      end.limits.push(negative(next.front))
      end.beside.push(next)
    }
    near = next
  }
  return end
}

/** Where an upright side stops that may go on around a slight bend. */
function farEndOf(sides: readonly Edge[], side: Edge, step: 1 | -1): Plane {
  let last = side
  for (let k = 1; k < sides.length; k++) {
    const next = sides.at((sides.indexOf(side) + step * k) % sides.length)!
    if (next.slope || Math.abs(turnFrom(last, next)) >= BEND) break
    last = next
  }
  return past(step > 0 ? last.to : last.from, [-step * side.along[0], -step * side.along[1]])
}

const isHeldAs = ({ hold: one }: Edge, { hold: other }: Edge) => one.slope === other.slope && one.thickness === other.thickness

const turnFrom = ({ along: [ax, ay] }: Edge, { along: [bx, by] }: Edge) => Math.atan2(ax * by - ay * bx, ax * bx + ay * by)

/** All that lies in front of a side and of the line that it is on. */
const wideStrip = ({ from: [x, y], along: [dx, dy], out: [ox, oy] }: Edge): Point[] =>
  ([[-1, 0], [-1, 1], [1, 1], [1, 0]] as const).map(([u, v]) => [x + (dx * u + ox * v) * REACH, y + (dy * u + oy * v) * REACH])

/** A part of the slope of a side without what lies behind another part of the dig. */
function seenFrom(side: Edge, sides: readonly Edge[], ring: Point[]): Polygon[] {
  if (ring.length < 3 || signedArea(ring) < SAME) return []
  const whole: Polygon = { outer: ring, holes: [] }
  const hidden = sides.flatMap(({ from, to, along, out }): Polygon[] => {
    if (out[0] * side.out[0] + out[1] * side.out[1] < SAME) return []
    const span = spanIn(ring, from, along, Math.hypot(to[0] - from[0], to[1] - from[1]))
    if (!span) return []
    const at = (distance: number, far = 0): Point => [from[0] + along[0] * distance + side.out[0] * far, from[1] + along[1] * distance + side.out[1] * far]
    if (!contains(whole, at((span[0] + span[1]) / 2), -SAME)) return []
    return [{ outer: [at(span[0]), at(span[0], REACH), at(span[1], REACH), at(span[1])], holes: [] }]
  })
  return hidden.length > 0 ? region([whole], hidden) : [whole]
}

// ---------------------------------------------------------------- half planes

/** The distance past a place in a direction. */
const past = ([x, y]: Point, [dx, dy]: Point): Plane => [dx, dy, -dx * x - dy * y]
const less = ([a, b, c]: Plane, [d, e, f]: Plane): Plane => [a - d, b - e, c - f]
const negative = ([a, b, c]: Plane): Plane => [-a, -b, -c]

const unit = ([x, y]: Point): Point => [x / Math.hypot(x, y), y / Math.hypot(x, y)]

/** The part of a convex ring where a plane is not negative. */
function clipped(ring: readonly Point[], plane: Plane): Point[] {
  return ring.flatMap((at, i): Point[] => {
    const next = ring[(i + 1) % ring.length]!
    const [here, there] = [heightOn(plane, at), heightOn(plane, next)]
    const kept = here >= 0 ? [at] : []
    if (here * there >= 0) return kept
    const part = here / (here - there)
    return [...kept, [at[0] + (next[0] - at[0]) * part, at[1] + (next[1] - at[1]) * part]]
  })
}
