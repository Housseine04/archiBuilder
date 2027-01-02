import { metres } from '../core/french'
import { flatten, pointAt, segmentsOf } from '../core/path'
import type { Path, Point } from '../core/types'
import { FINEST, HOLD, JOINED } from './limits'
import { angleOf, cleaned, cross, dot, from as going, gap, minus, rounded, towards } from './plane'
import { stepOf } from './snap'
import type { Entry, Touch } from './types'

/** One side of what is drawn, straight or along an arc. The bulge is the one of a path: positive when it swells to the left. */
export interface Stretch {
  from: Point
  to: Point
  bulge: number
}

/** What holds the middle of a stretch that is pulled. Null when the arc only keeps to a whole radius. */
type Hold = 'straight' | 'tangent' | 'half' | null

export interface Pulled {
  stretch: Stretch
  hold: Hold
}

/** The most that a stretch can be bent: an arc of 300 degrees. */
const MOST_BENT = Math.tan((300 * Math.PI) / 180 / 4)
/** The short straight parts of a wall stand this close to its arc, in metres. */
const ON_CIRCLE = 1e-3
/** A bulge keeps a radius of any size to the millimetre with this many parts of one. */
const PARTS = 1e10

export const pathOf = ({ from, to, bulge }: Stretch): Path => ({ points: [from, to], ...(bulge !== 0 && { bulges: { 0: bulge } }) })
export const middleOfArc = (stretch: Stretch): Point => pointAt(pathOf(stretch), lengthOf(stretch) / 2).at
export const pointsOf = (stretch: Stretch): Point[] => flatten(pathOf(stretch), false)
const lengthOf = (stretch: Stretch): number => segmentsOf(pathOf(stretch), false)[0]?.length ?? 0
const radiusOf = (stretch: Stretch): number | null => segmentsOf(pathOf(stretch), false)[0]?.arc?.radius ?? null

const bent = (stretch: Stretch, bulge: number): Stretch =>
  ({ ...stretch, bulge: Math.round(Math.max(-MOST_BENT, Math.min(MOST_BENT, bulge)) * PARTS) / PARTS })

/** The directions of travel at both ends, of length 1. */
export function headingsOf(stretch: Stretch): [start: Point, end: Point] {
  const path = pathOf(stretch)
  return [pointAt(path, 0).direction, pointAt(path, lengthOf(stretch)).direction]
}

/** The arc that goes through the hand. Two ends and a third point see each other under half of what the arc does not turn. */
function throughHand({ from, to }: Stretch, hand: Point): number {
  const [a, b] = [minus(from, hand), minus(to, hand)]
  const turn = cross(a, b)
  return turn === 0 ? 0 : (Math.hypot(...a) * Math.hypot(...b) + dot(a, b)) / turn
}

/** The same two ends and the same side, with a radius. Null when it is too short to go from one end to the other. */
function ofRadius(stretch: Stretch, radius: number): Stretch | null {
  const half = gap(stretch.from, stretch.to) / 2
  if (radius < half - 1e-9) return null
  const rest = Math.sqrt(Math.max(0, radius * radius - half * half))
  const rise = Math.abs(stretch.bulge) > 1 ? radius + rest : half * half / (radius + rest)
  return bent(stretch, (Math.sign(stretch.bulge) * rise) / half)
}

/**
 * The stretch with its middle under the hand. It holds when it is straight, when it goes on in the direction of what is at
 * one of its ends, and at half a circle. Otherwise its radius keeps to whole steps.
 * `before` and `after` are the directions of travel that come to its start and leave its end.
 */
export function pulled(stretch: Stretch, { at, reach, isFree }: Touch, before: readonly Point[] = [], after: readonly Point[] = []): Pulled {
  const { from, to } = stretch
  const half = gap(from, to) / 2
  const free = bent(stretch, throughHand(stretch, at))
  /** How far the middle of the arc is from that of another one. */
  const apart = (bulge: number) => half * Math.abs(free.bulge - bulge)
  const chord = angleOf(minus(to, from))
  const turnFrom = (direction: Point, angle: number) => ((angleOf(direction) - angle + 540) % 360) - 180
  const tangents = [...before.map((one) => turnFrom(one, chord)), ...after.map((one) => -turnFrom(one, chord))]
    .map((turn) => Math.tan((turn * Math.PI) / 360)).filter((bulge) => Math.abs(bulge) < MOST_BENT && half * Math.abs(bulge) > JOINED)
  const holds: [Hold, number][] = [['straight', 0], ...tangents.map((bulge): [Hold, number] => ['tangent', bulge]), ['half', Math.sign(free.bulge)]]
  const [found] = holds.filter(([, bulge]) => apart(bulge) <= (isFree ? 0 : reach * HOLD.middle)).sort(([, a], [, b]) => apart(a) - apart(b))
  if (found) return { stretch: bent(stretch, found[1]), hold: found[0] }
  const radius = radiusOf(free)!
  for (const step of isFree ? [FINEST] : [stepOf(reach), FINEST]) {
    const whole = ofRadius(free, rounded(radius, step))
    if (whole && apart(whole.bulge) <= reach) return { stretch: whole, hold: null }
  }
  return { stretch: free, hold: null }
}

/** A stretch with a typed radius or a typed length along its arc. Its start and its first direction stay. */
export function typed(stretch: Stretch, field: string, value: number): Stretch | { problem: string } {
  const radius = radiusOf(stretch)
  if (radius === null) return stretch
  if (field === 'radius') {
    const half = gap(stretch.from, stretch.to) / 2
    return ofRadius(stretch, value) ?? { problem: `Le rayon doit faire au moins la moitié de la distance entre les deux bouts : ${metres(half)}.` }
  }
  if (value <= JOINED) return { problem: 'Il faut une longueur supérieure à zéro.' }
  const bulge = Math.sign(stretch.bulge) * Math.tan(value / radius / 4)
  if (value / radius >= 2 * Math.PI || Math.abs(bulge) > MOST_BENT) return { problem: `Avec un rayon de ${metres(radius)}, un arc aussi long se refermerait sur lui-même.` }
  const [start] = headingsOf(stretch)
  const turn = -4 * Math.atan(bulge)
  const centre = going(stretch.from, [-start[1], start[0]], Math.sign(turn) * radius)
  const [x, y] = minus(stretch.from, centre)
  const to = cleaned([centre[0] + x * Math.cos(turn) - y * Math.sin(turn), centre[1] + x * Math.sin(turn) + y * Math.cos(turn)])
  return bent({ ...stretch, to }, bulge)
}

/** What can be typed for an arc. Its length changes only when its end is free. */
export const arcEntries = (stretch: Stretch, hasFreeEnd = true): Entry[] => [
  { field: 'radius', label: 'Rayon', unit: 'm', value: radiusOf(stretch) },
  ...(hasFreeEnd ? [{ field: 'length', label: "Longueur de l'arc", unit: 'm', value: lengthOf(stretch) } satisfies Entry] : []),
]

/** What happens when the hand lets go. `it` is "le mur" or "le côté". */
export function pullHint(hold: Hold, it: string): string {
  if (hold === 'straight') return `Relâchez pour garder ${it} droit.`
  if (hold === 'tangent') return 'Relâchez : la courbe prolonge ce qui la touche.'
  return hold === 'half' ? 'Relâchez pour garder un demi-cercle.' : 'Relâchez pour garder cette courbe, ou tapez son rayon exact.'
}

/** The pieces of a stretch between places along it, each given as a part of the whole from 0 to 1. */
export function cutAt(stretch: Stretch, places: readonly number[]): Stretch[] {
  const [path, length, turn] = [pathOf(stretch), lengthOf(stretch), Math.atan(stretch.bulge)]
  const at = (part: number): Point => (part <= 0 ? stretch.from : part >= 1 ? stretch.to : cleaned(pointAt(path, part * length).at))
  return places.slice(1).map((end, i) => bent({ from: at(places[i]!), to: at(end), bulge: 0 }, Math.tan(turn * (end - places[i]!))))
}

/** Where an arc crosses a straight line between two points, as parts of the whole from 0 to 1. */
export function crossings(stretch: Stretch, a: Point, b: Point): number[] {
  const arc = segmentsOf(pathOf(stretch), false)[0]?.arc
  if (!arc) return []
  const direction = towards(a, b)
  const near = dot(minus(arc.centre, a), direction)
  const aside = cross(direction, minus(arc.centre, a))
  if (Math.abs(aside) >= arc.radius) return []
  const reach = Math.sqrt(arc.radius ** 2 - aside ** 2)
  return [near - reach, near + reach].filter((along) => along >= -1e-9 && along <= gap(a, b) + 1e-9).flatMap((along) => {
    const [x, y] = minus(going(a, direction, along), arc.centre)
    const turn = ((Math.atan2(y, x) - arc.start) * Math.sign(arc.sweep)) % (2 * Math.PI)
    const part = (turn < 0 ? turn + 2 * Math.PI : turn) / Math.abs(arc.sweep)
    return part <= 1 ? [part] : []
  })
}

/** Where a point stands beside a stretch: how far to its left, and how far along it, as a part of the whole that is between 0 and 1 beside it. */
export function besideOf(stretch: Stretch, at: Point): { aside: number; part: number } {
  const arc = segmentsOf(pathOf(stretch), false)[0]?.arc
  if (!arc) {
    const [direction, way] = [towards(stretch.from, stretch.to), minus(at, stretch.from)]
    return { aside: cross(direction, way), part: dot(way, direction) / gap(stretch.from, stretch.to) }
  }
  const [x, y] = minus(at, arc.centre)
  const turn = ((Math.atan2(y, x) - arc.start) * Math.sign(arc.sweep)) % (2 * Math.PI)
  return { aside: Math.sign(stretch.bulge) * (Math.hypot(x, y) - arc.radius), part: (turn < 0 ? turn + 2 * Math.PI : turn) / Math.abs(arc.sweep) }
}

/** The point of a line that stands this far to the left of a stretch, as near as can be to where the line starts. Null when the line never comes there. */
export function onLine(stretch: Stretch, aside: number, at: Point, direction: Point): Point | null {
  const arc = segmentsOf(pathOf(stretch), false)[0]?.arc
  if (!arc) {
    const [along, way] = [towards(stretch.from, stretch.to), minus(stretch.from, at)]
    const turn = cross(direction, along)
    return Math.abs(turn) < 1e-9 ? null : going(at, direction, (cross(way, along) - aside) / turn)
  }
  const [way, reach] = [minus(at, arc.centre), arc.radius + Math.sign(stretch.bulge) * aside]
  const near = -dot(way, direction)
  const rest = near * near - dot(way, way) + reach * reach
  if (reach <= 0 || rest < 0) return null
  const root = Math.sqrt(rest)
  return going(at, direction, Math.abs(near - root) < Math.abs(near + root) ? near - root : near + root)
}

/** An outline of short straight parts, with true arcs again where it follows one of these circles. */
export function withArcs(ring: readonly Point[], circles: readonly { centre: Point; radius: number }[]): Path {
  const n = ring.length
  const at = (i: number) => ring[i % n]!
  const circleOf = (i: number) => circles.find(({ centre, radius }) => [i, i + 1, i + 2].every((k) => Math.abs(gap(at(k), centre) - radius) < ON_CIRCLE)
    && angleBetween(minus(at(i), centre), minus(at(i + 1), centre)) * angleBetween(minus(at(i + 1), centre), minus(at(i + 2), centre)) > 0)
  // The outline is read from a corner, so that no arc is cut in two where it begins.
  const first = ring.findIndex((_, i) => circleOf(i) !== circleOf(i + n - 1))
  const points: Point[] = []
  const bulges: Record<number, number> = {}
  for (let i = Math.max(0, first), last = i + n; i < last;) {
    const circle = circleOf(i)
    points.push(circle ? going(circle.centre, towards(circle.centre, at(i)), circle.radius) : at(i))
    let [end, turn] = [i + 1, 0]
    if (circle) {
      const step = (k: number) => angleBetween(minus(at(k), circle.centre), minus(at(k + 1), circle.centre))
      turn = step(i)
      while (end < last && turn * step(end) > 0 && Math.abs(turn + step(end)) <= Math.PI + 1e-6 && Math.abs(gap(at(end + 1), circle.centre) - circle.radius) < ON_CIRCLE) turn += step(end++)
      bulges[points.length - 1] = bent({ from: at(i), to: at(end), bulge: 0 }, -Math.tan(turn / 4)).bulge
    }
    i = end
  }
  return { points, ...(Object.keys(bulges).length > 0 && { bulges }) }
}

/** From one direction to another, in radians, positive anticlockwise. */
const angleBetween = (a: Point, b: Point) => Math.atan2(cross(a, b), dot(a, b))
