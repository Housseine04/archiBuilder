import type { Id, Point } from '../core/types'
import { endsOf } from './body'
import { boxesMeet, boxOf, distanceTo } from './polygon'
import type { End } from './strip'
import type { JoinedWalls } from './walls'

/** What is further from where it should be than this was not meant to be there, as for the ends that are joined. */
const EXACT = 0.01
/** What is left open between two walls and is smaller than this is a slip of the hand. */
const OPEN = 0.1

/** Two walls that were meant to meet, and that do not quite. */
export interface Miss {
  walls: [Id, Id]
  /** Whether nothing closes the corner. When it is closed, the walls pass each other by a little. */
  isOpen: boolean
  /** What is left between them, or how far the end of each one is from the other, in metres. */
  by: number[]
  at: Point
}

interface Tip {
  body: number
  side: 0 | 1
  end: End
}

const tipsOf = ({ bodies }: JoinedWalls): Tip[] => bodies.flatMap((body, i) => endsOf(body).map((end, side): Tip => ({ body: i, side: side as 0 | 1, end })))
const isLoose = ({ joints }: JoinedWalls) => ({ body, side }: Tip) => joints[body]![side].kind === 'free'

/** The ends of walls that meet nothing. */
export const looseEnds = (storey: JoinedWalls): Point[] => tipsOf(storey).filter(isLoose(storey)).map(({ end }) => end.at)

/** The corners of a storey that are not quite made. */
export function missesOf(storey: JoinedWalls): Miss[] {
  const { bodies, joints, outlines } = storey
  const tips = tipsOf(storey)
  const miss = (a: Tip, other: number, isOpen: boolean, by: number[]): Miss => ({ walls: [bodies[a.body]!.id, bodies[other]!.id], isOpen, by, at: a.end.at })

  const corners = tips.flatMap((tip): Miss[] => {
    const joint = joints[tip.body]![tip.side]
    if (joint.kind !== 'mitre' || 2 * joint.body + joint.side < 2 * tip.body + tip.side) return []
    const other = tips[2 * joint.body + joint.side]!
    // Seen from the wall that starts there, whatever the walls are called.
    const [a, b] = tip.side > other.side ? [other, tip] : [tip, other]
    if (gapBetween(a.end, b.end) <= EXACT) return []
    const by = [asideOf(a.end, b.end), asideOf(b.end, a.end)].filter((distance) => distance > EXACT)
    return by.length > 0 ? [miss(a, b.body, false, by)] : []
  })

  const loose = tips.filter(isLoose(storey))
  const boxes = outlines.map(({ outer }) => boxOf(outer))
  /** Going on a little further, a wall would meet another one. */
  const ahead = loose.flatMap((a): Miss[] => {
    const { at, direction } = a.end
    const [nearest] = outlines.flatMap((outline, other) => {
      if (other === a.body || !boxesMeet(boxes[other]!, boxOf([at]), OPEN)) return []
      const distance = distanceTo(outline, at, [-direction[0], -direction[1]])
      return distance <= OPEN ? [{ other, distance }] : []
    }).sort((x, y) => x.distance - y.distance)
    return nearest ? [miss(a, nearest.other, true, [nearest.distance])] : []
  })
  /** Or both would, at the corner that neither of them reaches. */
  const between = loose.flatMap((a, i) => loose.slice(i + 1).flatMap((b): Miss[] => {
    const distance = gapBetween(a.end, b.end)
    return a.body !== b.body && distance <= OPEN && !isParallel(a.end, b.end) ? [miss(a, b.body, true, [distance])] : []
  }))
  const open = [...ahead, ...between]
  return [...corners, ...open.filter(({ walls }, i) => !open.slice(0, i).some((before) => walls.every((id) => before.walls.includes(id))))]
}

const gapBetween = (a: End, b: End) => Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1])
const isParallel = (a: End, b: End) => Math.abs(a.direction[0] * b.direction[1] - a.direction[1] * b.direction[0]) < EXACT

/** How far an end is from the line of another wall, or from one of its faces when it is nearer. */
function asideOf({ at }: End, { at: start, normal, offsets }: End): number {
  const aside = (at[0] - start[0]) * normal[0] + (at[1] - start[1]) * normal[1]
  return Math.min(...[0, offsets[0]!, offsets.at(-1)!].map((offset) => Math.abs(aside - offset)))
}
