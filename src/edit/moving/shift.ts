import type { Id, Point } from '../../core/types'
import { boxOf } from '../../plan/polygon'
import { FINEST, HOLD, MOST_CORNERS } from '../limits'
import { cross, dot, gap, minus, nearest, plus, rounded, times } from '../plane'
import type { Scene } from '../scene'
import { cornersBelow, nearestAxis, stepOf } from '../snap'
import type { Overlay, Touch } from '../types'

/** What moves as a whole, and what it can hold on to. */
interface Moved {
  /** The corners that hold on to those that stay. */
  corners: readonly Point[]
  moving: ReadonlySet<Id>
  /** The only direction it can go, of length 1. */
  only?: Point | undefined
  /** Also holds on to the faces of the walls. */
  hasFaces?: boolean
}

interface Shift {
  by: Point
  marks: Overlay[]
}

/** How far something goes with the hand: corner on corner first, then in line with a corner, then by whole steps. */
export function shiftOf(scene: Scene, { corners, moving, only, hasFaces }: Moved, press: Touch, hand: Touch): Shift {
  const way = minus(hand.at, press.at)
  const directions = only ? [only] : hand.isStraight ? [nearestAxis(scene, way)] : scene.axes
  const { reach } = hand
  const step = hand.isFree ? FINEST : stepOf(reach)
  const whole = (direction: Point) => times(direction, rounded(dot(way, direction), step))
  const steps = directions.map(whole).reduce(plus)
  if (hand.isFree || corners.length > MOST_CORNERS) return { by: steps, marks: [] }

  const still = [
    ...scene.corners.flatMap(({ at, owner }) => (moving.has(owner) ? [] : [at])), ...cornersBelow(scene),
    ...(hasFaces ? scene.faces().flatMap(({ from, owner }) => (moving.has(owner) ? [] : [from])) : []),
  ]
  if (directions.length === 2) {
    const held = nearest(corners.flatMap((corner) => {
      const goal = plus(corner, way)
      const at = nearest(still, reach, (one) => gap(one, goal))
      return at ? [{ at, by: minus(at, corner), far: gap(at, goal) }] : []
    }), reach, ({ far }) => far)
    if (held) return { by: held.by, marks: [{ kind: 'snap', at: held.at, to: 'end' }] }
  }

  const lines: Array<{ corner: Point; at: Point }> = []
  const by = directions.map((direction) => {
    const along = dot(way, direction)
    let best = { aside: reach * HOLD.alignment, line: null as { corner: Point; at: Point } | null, by: 0 }
    for (const corner of corners) {
      for (const at of still) {
        const needed = dot(minus(at, corner), direction)
        if (Math.abs(needed - along) < best.aside) best = { aside: Math.abs(needed - along), line: { corner, at }, by: needed }
      }
    }
    if (!best.line) return whole(direction)
    lines.push(best.line)
    return times(direction, best.by)
  }).reduce(plus)
  return {
    by,
    marks: lines.map(({ corner, at }): Overlay => ({ kind: 'line', points: [at, plus(corner, by)], closed: false, look: 'guide' })),
  }
}

/** The direction square to a line, on the side where the hand goes. */
export const squareTo = (direction: Point, way: Point): Point => times([-direction[1], direction[0]], Math.sign(cross(direction, way)) || 1)

/** The middle of some places, such as the centre of what turns. */
export function centreOf(points: readonly Point[]): Point {
  const { minX, minY, maxX, maxY } = boxOf(points)
  return [(minX + maxX) / 2, (minY + maxY) / 2]
}
