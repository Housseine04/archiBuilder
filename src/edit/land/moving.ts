import { crossesItself } from '../../core/geometry'
import { flatten } from '../../core/path'
import type { Point } from '../../core/types'
import { measure } from '../ghost'
import { withPoint, withSide } from '../moving/rings'
import { shiftOf, squareTo } from '../moving/shift'
import { gap, middleOf, minus, plus, towards } from '../plane'
import type { Scene } from '../scene'
import { snap, snapMarks } from '../snap'
import type { Overlay, Touch } from '../types'
import { isClosed, pathOf, shifted, withPath } from './parts'
import type { LandPart } from './types'

/** What the hand has taken of a part: one of its points, one of its sides, or all of it. */
export type Grab = { kind: 'point' | 'side'; index: number } | { kind: 'whole' }

interface Handle {
  at: Point
  grab: Exclude<Grab, { kind: 'whole' }>
}

/** What a part becomes if the hand lets go now. */
export interface Moved {
  part: LandPart
  marks: Overlay[]
  problem: string | null
}

const CROSSED = 'Ce contour se croise lui-même.'

/** The points of a part, and the middles of the straight sides of an outline. */
export function handlesOf(part: LandPart): Handle[] {
  const { points, bulges = {} } = pathOf(part)
  return [
    ...points.map((at, index): Handle => ({ at, grab: { kind: 'point', index } })),
    ...(isClosed(part) ? points.flatMap((at, index): Handle[] => ((bulges[index] ?? 0) === 0 ? [{ at: middleOf(at, points[(index + 1) % points.length]!), grab: { kind: 'side', index } }] : [])) : []),
  ]
}

/** What a hand that pressed somewhere does to a part, for each place where it goes. Nothing else moves. */
export function movementOf(scene: Scene, part: LandPart, grab: Grab, press: Touch): (hand: Touch) => Moved {
  const path = pathOf(part)
  const { points } = path
  const moving = new Set([part.id])
  const done = (next: LandPart, marks: Overlay[]): Moved => ({ part: next, marks, problem: isClosed(next) && crossesItself({ points: flatten(pathOf(next), true) }) ? CROSSED : null })
  const at = (i: number) => points[(i + points.length) % points.length]!

  if (grab.kind === 'point') {
    const { index } = grab
    const beside = [index - 1, index + 1].filter((i) => points.length > 1 && (isClosed(part) || (i >= 0 && i < points.length))).map(at)
    const aim = { left: at(index), moving, hasFaces: true, tracks: beside.map((one) => ({ at: one, direction: towards(one, at(index)) })) }
    return (hand) => {
      const held = snap(scene, { ...hand, at: plus(at(index), minus(hand.at, press.at)) }, aim)
      return done(withPath(part, withPoint(path, index, held.at)), [...beside.filter((one) => gap(one, held.at) > 0).map((one) => measure(one, held.at)), ...snapMarks(held)])
    }
  }
  const corners = grab.kind === 'side' ? [at(grab.index), at(grab.index + 1)] : points
  const only = grab.kind === 'side' ? squareTo(towards(corners[0]!, corners[1]!), [0, 0]) : undefined
  return (hand) => {
    const { by, marks } = shiftOf(scene, { corners, moving, only, hasFaces: true }, press, hand)
    if (grab.kind === 'whole') return done(shifted(part, by), marks)
    const next = withSide(path, grab.index, by)
    const sides = [grab.index - 1, grab.index + 1].map((i) => [next.points.at(i % points.length)!, next.points[(i + 1 + points.length) % points.length]!] as const)
    return done(withPath(part, next), [...sides.map(([from, to]) => measure(from, to)), ...marks])
  }
}
