import { changed, type Things } from '../../around/changes'
import { dragCorner, dragSide, moveNeighbour, moveTree, outlineOf, ringOf, type Corner, type Done, type Site } from '../../around/gestures'
import { isHidden } from '../../around/heights'
import type { Id, Point, SiteOutline, Surroundings } from '../../core/types'
import { ghost, measure } from '../../edit/ghost'
import { JOINED } from '../../edit/limits'
import { shiftOf, squareTo } from '../../edit/moving/shift'
import { cross, gap, leftOf, middleOf, minus, nearest, nearestOn, plus, towards } from '../../edit/plane'
import { edgeOf } from '../../edit/scene'
import { snap, snapMarks, type Aim, type Held, type Line } from '../../edit/snap'
import type { Overlay, Touch } from '../../edit/types'
import type { Polygon } from '../../plan/polygon'

/**
 * What a hand takes of a neighbour or a tree on the plan of the site, and what it makes of it while it moves. The magnet, the handles
 * and the figures are those of the drawing board. Nothing here changes anything: a gesture ends with the commands of `around/gestures`.
 */

/** A corner of the selected neighbour, or the side that starts there. */
export interface Part {
  kind: 'corner' | 'side'
  at: Corner
}

export type Grab = Part | { kind: 'whole' }

export interface Handle {
  at: Point
  part: Part
}

/** What the building of the project is called among the things that hold the hand. */
const BUILDING: Id = '*'
/** The neighbours further than this from the hand do not hold it, in metres. */
const NEAR = 80
const EAST_NORTH: readonly [Point, Point] = [[1, 0], [0, 1]]
/** Outlines are kept to the centimetre, in metres. */
const CENTIMETRE = 0.01

const ringsOf = (outline: SiteOutline) => outline.flatMap(({ outer, holes }, part) => [outer, ...holes].map((points, ring) => ({ points, part, ring })))
export const isSamePart = (a: Part | null, b: Part | null): boolean =>
  a === b || (a !== null && b !== null && a.kind === b.kind && a.at.part === b.at.part && a.at.ring === b.at.ring && a.at.corner === b.at.corner)

/** The corners, then the middles of the sides that are at least this long: a shorter one cannot be told from its ends. */
export function handlesOf(outline: SiteOutline, shortest: number): Handle[] {
  return ringsOf(outline).flatMap(({ points, part, ring }) => [
    ...points.map((at, corner): Handle => ({ at, part: { kind: 'corner', at: { part, ring, corner } } })),
    ...points.flatMap((from, corner): Handle[] => {
      const to = points[(corner + 1) % points.length]!
      return gap(from, to) >= shortest ? [{ at: middleOf(from, to), part: { kind: 'side', at: { part, ring, corner } } }] : []
    }),
  ])
}

/** The handle under the hand: the nearest one, a corner before a side. */
export const handleAt = (handles: readonly Handle[], at: Point, reach: number): Handle | undefined => nearest(handles, reach, (one) => gap(one.at, at))

/** The side under the hand, for one that is too short on the screen to have a handle. */
export function sideAt(outline: SiteOutline, at: Point, reach: number): Part | undefined {
  const sides = ringsOf(outline).flatMap(({ points, part, ring }) => points.map((from, corner) => ({ from, to: points[(corner + 1) % points.length]!, part: { kind: 'side', at: { part, ring, corner } } satisfies Part })))
  return nearest(sides, reach, ({ from, to }) => nearestOn(at, from, to).gap)?.part
}

/** The two ends of a side. */
export function endsOf(outline: SiteOutline, side: Corner): [Point, Point] | undefined {
  const ring = ringOf(outline, side)
  const [from, to] = [ring?.[side.corner], ring?.[(side.corner + 1) % (ring?.length ?? 1)]]
  return from && to ? [from, to] : undefined
}

/** The two directions of some outlines, from their longest side. East and north when there is none. */
export function axesOf(outlines: ReadonlyArray<{ outer: readonly Point[] }>): readonly [Point, Point] {
  let [longest, axes] = [0, EAST_NORTH]
  for (const { outer } of outlines) {
    outer.forEach((from, i) => {
      const to = outer[(i + 1) % outer.length]!
      if (gap(from, to) <= longest) return
      longest = gap(from, to)
      axes = [towards(from, to), leftOf(towards(from, to))]
    })
  }
  return axes
}

/**
 * What holds the hand on the plan of the site: the corners and the walls of the neighbours that are shown around a place, and those of
 * the building where it stands. `axes` are the directions that lengths and alignments follow.
 */
export function heldOf({ neighbours }: Pick<Things, 'neighbours'>, around: Surroundings, building: readonly Polygon[], near: Point, axes: readonly [Point, Point]): Held {
  const isNear = ({ outer }: Polygon) => outer.some(([x, y]) => Math.abs(x - near[0]) <= NEAR && Math.abs(y - near[1]) <= NEAR)
  const rings = [
    ...neighbours.flatMap(({ id, footprint }) => (isHidden(around, id) ? [] : footprint.map((shape) => ({ id, shape })))),
    ...building.map((shape) => ({ id: BUILDING, shape })),
  ].filter(({ shape }) => isNear(shape)).flatMap(({ id, shape: { outer, holes } }) => [outer, ...holes].map((points) => ({ id, points })))
  return {
    corners: rings.flatMap(({ id, points }) => points.map((at) => ({ at, owner: id }))),
    edges: rings.flatMap(({ id, points }) => points.map((from, i) => edgeOf(from, points[(i + 1) % points.length]!, id))),
    walls: new Map(), axes, faces: () => [], below: () => null,
  }
}

/** What a gesture makes of a neighbour or a tree, before the hand lets go. */
export interface Shaping {
  /** What the step to undo is called. */
  label: string
  done: Done<SiteOutline | Point>
  overlay: Overlay[]
  /** The corner or the side that was pulled, as it is counted in what the gesture made: an outline turned inside out is kept the other way round. */
  part: Part | null
}

/** The hand stays as far from what it pulls as it was when it took it. */
const carried = (hand: Touch, press: Touch, at: Point): Touch => ({ ...hand, at: plus(at, minus(hand.at, press.at)) })
const isOutline = (now: SiteOutline | Point): now is SiteOutline => typeof now[0] !== 'number'
const ringsIn = (outline: SiteOutline) => outline.flatMap(({ outer, holes }) => [outer, ...holes])
const long = (from: Point, to: Point): Overlay[] => (gap(from, to) > JOINED ? [measure(from, to)] : [])

/**
 * What a hand that pressed on a neighbour or a tree does to it, for each place where it goes. Null when there is nothing to take:
 * a neighbour without an outline, or a corner that is not there.
 */
export function shapingOf(site: Site, scene: Held, id: Id, grab: Grab, press: Touch): ((hand: Touch) => Shaping) | null {
  const moving = new Set([id])
  const outline = outlineOf(site, id)
  if (!outline) {
    const tree = changed(site.extract, site.around).trees.find((one) => one.id === id)
    if (!tree || grab.kind !== 'whole') return null
    return (hand) => {
      const { by, marks } = shiftOf(scene, { corners: [tree.at], moving }, press, hand)
      return { label: 'Arbre déplacé', done: moveTree(site, id, by), overlay: marks, part: null }
    }
  }
  /** The outline as it would be, or the one of before in the colour of a refusal. */
  const shown = (label: string, done: Done<SiteOutline | Point>, marks: Overlay[], part: Part | null = null, tried: SiteOutline = outline): Shaping =>
    ({ label, done, part, overlay: ['now' in done && isOutline(done.now) ? ghost(ringsIn(done.now)) : ghost(ringsIn(tried), true), ...marks] })
  /** The ring that is reshaped, as the gesture made it. */
  const made = (done: Done<SiteOutline>) => ('now' in done && grab.kind !== 'whole' ? ringOf(done.now, grab.at) : undefined)

  if (grab.kind === 'whole') {
    const corners = outline.flatMap(({ outer }) => outer)
    return (hand) => {
      const { by, marks } = shiftOf(scene, { corners, moving }, press, hand)
      return shown('Voisin déplacé', moveNeighbour(site, id, by), marks)
    }
  }

  const ring = ringOf(outline, grab.at)
  const { corner } = grab.at
  if (!ring || !ring[corner]) return null
  const at = (i: number) => ring[((i % ring.length) + ring.length) % ring.length]!
  const [before, here, next, after] = [at(corner - 1), at(corner), at(corner + 1), at(corner + 2)]

  if (grab.kind === 'corner') {
    // Along one of its own sides, a corner changes a length and no angle.
    const aim: Aim = { left: here, moving, tracks: [before, next].map((far): Line => ({ at: far, direction: towards(far, here) })) }
    return (hand) => {
      const held = snap(scene, carried(hand, press, here), aim)
      const tried = outline.map((one, part) => (part !== grab.at.part ? one : grab.at.ring === 0 ? { ...one, outer: ring.with(corner, held.at) } : { ...one, holes: one.holes.with(grab.at.ring - 1, ring.with(corner, held.at)) }))
      const done = dragCorner(site, id, grab.at, held.at)
      const now = made(done)
      const part: Part = now ? { kind: 'corner', at: { ...grab.at, corner: now.reduce((best, one, i) => (gap(one, held.at) < gap(now[best]!, held.at) ? i : best), 0) } } : grab
      return shown('Angle du voisin déplacé', done, [...long(before, held.at), ...long(held.at, next), ...snapMarks(held)], part, tried)
    }
  }

  const square = squareTo(towards(here, next), [0, 0])
  return (hand) => {
    const { by, marks } = shiftOf(scene, { corners: [here, next], moving, only: square }, press, hand)
    const done = dragSide(site, id, grab.at, plus(here, by))
    const now = made(done)
    // The side that moved lies on the line where the hand put it.
    const through = plus(here, by)
    const isOn = (one: Point) => Math.abs(cross(minus(one, through), towards(here, next))) < 2 * CENTIMETRE
    const middle = plus(middleOf(here, next), by)
    const side = (now ?? []).reduce((best, one, i) => {
      const end = now![(i + 1) % now!.length]!
      return isOn(one) && isOn(end) && (best < 0 || gap(middleOf(one, end), middle) < gap(middleOf(now![best]!, now![(best + 1) % now!.length]!), middle)) ? i : best
    }, -1)
    const around = now && side >= 0 ? [-1, 0, 1, 2].map((step) => now[(side + step + now.length) % now.length]!) : [before, here, next, after]
    return shown('Côté du voisin déplacé', done, [...long(around[0]!, around[1]!), ...long(around[1]!, around[2]!), ...long(around[2]!, around[3]!), ...marks], side >= 0 ? { kind: 'side', at: { ...grab.at, corner: side } } : grab)
  }
}
