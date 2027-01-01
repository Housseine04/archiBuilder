import type { Id, Point } from '../core/types'
import { ANGLE, FINEST, HOLD, JOINED, STEP } from './limits'
import { angleOf, cleaned, cross, dot, from as going, gap, meet, middleOf, minus, nearest, nearestOn, ofAngle, rounded, times, towards } from './plane'
import { edgeOf, isInside, isNear, placeAlong, type Edge, type Scene } from './scene'
import type { Overlay, Touch } from './types'

type Reason = Extract<Overlay, { kind: 'snap' }>['to']

/** What holds the hand: the plan of a storey, or anything else that gives its corners and its lines in the same way. */
export type Held = Pick<Scene, 'corners' | 'edges' | 'walls' | 'axes' | 'faces' | 'below'>

export interface Snap {
  at: Point
  /** Why this point. Null when it only keeps to whole steps. */
  to: Reason | null
  /** The lines that hold it. */
  guides: Array<[Point, Point]>
}

/** What helps the hand at one moment. */
export interface Aim {
  /** The last point: lengths and angles are counted from it. */
  from?: Point | undefined
  /** The first point, when touching it closes what is drawn. */
  first?: Point | undefined
  /** The only direction allowed from the last point: an angle that was typed. */
  direction?: Point | undefined
  /** Lines to keep to: those of the walls whose corner moves. */
  tracks?: readonly Line[]
  /** Also holds on to the faces of the walls and to the edges of floors, not only to the lines of the walls. */
  hasFaces?: boolean
  /** Draws a wall: beside another one it holds on to the face that it touches, and in its thickness to its line. */
  isWall?: boolean
  /** Half the width of what is drawn by its middle: its side holds on to the faces of the walls too. */
  beside?: number | undefined
  /** Other points of what is being drawn. */
  own?: readonly Point[]
  /** The place that a corner leaves: it no longer holds it. */
  left?: Point | undefined
  /** Elements that move with the hand. They hold nothing, except the other corners of a wall whose corner moves. */
  moving?: ReadonlySet<Id>
}

/** Through a point, in a direction of length 1. */
export interface Line {
  at: Point
  direction: Point
}

/** The line that the hand follows. A weak one gives way to an alignment. */
interface Guide extends Line {
  isWeak?: boolean
}

export const stepOf = (reach: number): number => (reach > STEP.from ? STEP.large : STEP.small)

export function snap(scene: Held, touch: Touch, aim: Aim = {}): Snap {
  const { at: hand, reach, isFree, isStraight } = touch
  const { from, first, direction } = aim
  if (isFree) return { at: toGrid(hand, [[1, 0], [0, 1]], FINEST), to: null, guides: [] }
  const forced = direction ?? (isStraight && from ? nearestAxis(scene, minus(hand, from)) : undefined)
  if (from && forced) return onForced(scene, touch, aim, { at: from, direction: forced })

  if (first && gap(first, hand) <= reach) return { at: first, to: 'close', guides: [] }
  const end = nearest(cornersFor(scene, aim), reach, (at) => gap(at, hand)) ?? nearest(facesFor(scene, hand, aim).map(({ from: corner }) => corner), reach, (at) => gap(at, hand))
  if (end) return { at: end, to: 'end', guides: [] }

  const guide = guideOf(scene, touch, aim)
  return onEdge(scene, touch, aim, guide) ?? inSpace(scene, touch, aim, guide)
}

function* cornersFor(scene: Held, { left, moving, own }: Aim): Iterable<Point> {
  for (const { at, owner } of scene.corners) {
    if (left ? gap(left, at) > JOINED : !moving?.has(owner)) yield at
  }
  yield* cornersBelow(scene)
  yield* own ?? []
}

/** Of the walls of the storey below. */
export const cornersBelow = (scene: Held): Point[] => [...scene.below()?.walls.values() ?? []].flatMap(({ wall }) => wall.path.points)

/** The faces that hold the hand, and not only the lines of the walls. */
function facesFor(scene: Held, hand: Point, { hasFaces, isWall, moving }: Aim): Edge[] {
  if (!hasFaces && (!isWall || [...scene.walls.values()].some((place) => isInside(place, hand)))) return []
  return scene.faces().filter(({ owner }) => !moving?.has(owner) && (hasFaces || scene.walls.has(owner)))
}

/** On a wall: where it crosses another one or the line that the hand follows, at its middle, in line with a corner, or anywhere. */
function onEdge(scene: Held, { at: hand, reach }: Touch, aim: Aim, guide: Guide | null): Snap | null {
  const near = edgesNear(scene, hand, reach, aim)
  const [first] = near
  if (!first) return null
  const { edge, at: place, along } = first
  const wall = lineOf(edge)
  /** Where another line crosses this wall, close to the hand. */
  const crossed = (line: Line, limit: number) => {
    const at = meet(wall.at, wall.direction, line.at, line.direction)
    return at && gap(at, place) <= limit && nearestOn(at, edge.from, edge.to).gap <= FINEST ? cleaned(at) : undefined
  }

  for (const { edge: other } of near.slice(1)) {
    const at = crossed(lineOf(other), reach)
    if (at && nearestOn(at, other.from, other.to).gap <= FINEST) return { at, to: 'crossing', guides: [] }
  }
  const square = guide && crossed(guide, reach)
  if (square) return { at: square, to: 'crossing', guides: [[guide.at, square]] }
  const middle = middleOf(edge.from, edge.to)
  if (gap(middle, place) <= reach * HOLD.middle) return { at: cleaned(middle), to: 'middle', guides: [] }
  for (const line of alignmentsAt(scene, hand, reach * HOLD.alignment, aim)) {
    const at = crossed(line, reach * HOLD.alignment)
    if (at && gap(at, line.at) > JOINED) return { at, to: 'alignment', guides: [[line.at, at]] }
  }
  const held = Math.min(gap(edge.from, edge.to), rounded(along, stepOf(reach)))
  return { at: cleaned(going(edge.from, wall.direction, held)), to: 'wall', guides: [] }
}

const lineOf = ({ from, to }: Edge): Line => ({ at: from, direction: towards(from, to) })

type OnEdge = { edge: Edge } & ReturnType<typeof nearestOn>

/** The lines under the hand, the nearest first. A hand in the thickness of a wall is on its line. */
function edgesNear(scene: Held, hand: Point, reach: number, aim: Aim): OnEdge[] {
  const within = (edges: readonly Edge[], limit: number) => edges.flatMap((edge): OnEdge[] => {
    if (aim.moving?.has(edge.owner) || !isNear(edge.box, hand, limit)) return []
    const on = nearestOn(hand, edge.from, edge.to)
    return on.gap <= limit ? [{ edge, ...on }] : []
  })
  const faces = facesFor(scene, hand, aim)
  const { beside } = aim
  const aside = beside === undefined ? [] : faces.flatMap((edge) => (scene.walls.has(edge.owner) && isNear(edge.box, hand, reach + beside) ? [pushedOut(edge, beside)] : []))
  const found = [scene.edges, scene.below()?.edges ?? [], faces, aside].flatMap((edges) => within(edges, reach))
  if (!aim.hasFaces) {
    for (const place of scene.walls.values()) {
      const { gap: distance } = placeAlong(place, hand)
      if (distance > reach && isInside(place, hand)) found.push(...within(place.edges, distance + 1e-9))
    }
  }
  return found.sort((a, b) => a.gap - b.gap)
}

/** A side of an outline, further out. */
function pushedOut({ from, to, owner }: Edge, by: number): Edge {
  const [x, y] = towards(from, to)
  return edgeOf(going(from, [y, -x], by), going(to, [y, -x], by), owner)
}

export function nearestAxis({ axes: [main, square] }: Held, way: Point): Point {
  const [a, b] = [dot(way, main), dot(way, square)]
  return Math.abs(a) >= Math.abs(b) ? times(main, Math.sign(a) || 1) : times(square, Math.sign(b))
}

/** The line that the hand follows from the last point: that of the walls nearby first, then every 15 degrees. */
function guideOf(scene: Held, { at: hand, reach }: Touch, { from, tracks = [] }: Aim): Guide | null {
  const aside = ({ at, direction }: Line) => Math.abs(cross(direction, minus(hand, at)))
  const track = nearest(tracks, reach, aside)
  if (track) return forwards(track, hand)
  if (!from || gap(from, hand) <= reach) return null

  const limit = Math.min(reach, gap(from, hand) * Math.sin((ANGLE.widest * Math.PI) / 180))
  const isNearby = (edge: Edge) => [from, hand].some((at) => isNear(edge.box, at, ANGLE.nearby) && nearestOn(at, edge.from, edge.to).gap <= ANGLE.nearby)
  // The short straight parts that stand for a curve are no direction.
  const isCurved = ({ owner }: Edge) => scene.walls.get(owner)?.wall.path.bulges !== undefined
  const directions = [...scene.axes, ...scene.edges.filter((edge) => isNearby(edge) && !isCurved(edge)).flatMap((edge): Point[] => {
    const { direction } = lineOf(edge)
    return [direction, [-direction[1], direction[0]]]
  })]
  const strong = nearest(directions.map((direction): Line => ({ at: from, direction })), limit, aside)
  if (strong) return forwards(strong, hand)
  const base = angleOf(scene.axes[0])
  const turn = Math.round((angleOf(minus(hand, from)) - base) / ANGLE.step) * ANGLE.step
  const weak: Guide = { at: from, direction: ofAngle(base + turn), isWeak: true }
  return aside(weak) <= limit ? weak : null
}

/** The same line, towards the hand. */
const forwards = ({ at, direction }: Line, hand: Point): Line => ({ at, direction: times(direction, dot(direction, minus(hand, at)) < 0 ? -1 : 1) })

/** The nearest corner in line with the hand, along each direction of the building. */
function alignmentsAt(scene: Held, hand: Point, limit: number, aim: Aim): Line[] {
  return scene.axes.flatMap((direction): Line[] => {
    const at = nearest(cornersFor(scene, aim), limit + 1, (corner) => {
      const way = minus(hand, corner)
      const aside = Math.abs(cross(direction, way))
      // Of the corners on the same line, the one beside the hand.
      return aside > limit ? Infinity : aside + Math.hypot(...way) * 1e-6
    })
    return at ? [{ at, direction }] : []
  })
}

/** Away from the walls. */
function inSpace(scene: Held, { at: hand, reach }: Touch, aim: Aim, guide: Guide | null): Snap {
  const lines = alignmentsAt(scene, hand, reach * HOLD.alignment, aim)
  const [a, b] = lines
  if (guide) {
    const held = onGuide(guide, hand, reach * HOLD.alignment, reach, lines)
    if (!guide.isWeak || held.to === 'alignment' || !a) return held
  }
  if (a && b) {
    const at = cleaned(meet(a.at, a.direction, b.at, b.direction)!)
    return { at, to: 'alignment', guides: [[a.at, at], [b.at, at]] }
  }
  if (a) {
    const at = cleaned(going(a.at, a.direction, rounded(dot(minus(hand, a.at), a.direction), stepOf(reach))))
    return { at, to: 'alignment', guides: [[a.at, at]] }
  }
  const { from } = aim
  if (!from) return { at: toGrid(hand, scene.axes, stepOf(reach)), to: null, guides: [] }
  return { at: cleaned(going(from, towards(from, hand), rounded(gap(from, hand), stepOf(reach)))), to: null, guides: [] }
}

/** On the line that the hand follows: where an alignment crosses it, or at a whole length. */
function onGuide({ at: start, direction }: Line, hand: Point, limit: number, reach: number, lines: readonly Line[]): Snap {
  const along = dot(minus(hand, start), direction)
  for (const line of lines) {
    const at = meet(start, direction, line.at, line.direction)
    if (at && gap(at, going(start, direction, along)) <= limit && gap(at, line.at) > JOINED) return { at: cleaned(at), to: 'alignment', guides: [[start, at], [line.at, at]] }
  }
  const at = cleaned(going(start, direction, rounded(along, stepOf(reach))))
  return { at, to: 'angle', guides: [[start, at]] }
}

/** On the only line allowed, however far the hand is from it. */
function onForced(scene: Held, { at: hand, reach }: Touch, aim: Aim, line: Line): Snap {
  const place = going(line.at, line.direction, Math.max(0, dot(minus(hand, line.at), line.direction)))
  for (const { edge } of edgesNear(scene, place, reach, aim)) {
    const at = meet(line.at, line.direction, edge.from, lineOf(edge).direction)
    if (at && gap(at, place) <= reach && nearestOn(at, edge.from, edge.to).gap <= FINEST) return { at: cleaned(at), to: 'crossing', guides: [[line.at, at]] }
  }
  return onGuide(line, place, reach, reach, alignmentsAt(scene, place, reach, aim))
}

const toGrid = (at: Point, [main, square]: readonly [Point, Point], step: number): Point =>
  cleaned(going(going([0, 0], main, rounded(dot(at, main), step)), square, rounded(dot(at, square), step)))

/** The nearest place at whole steps along the directions of the building. */
export const onGrid = ({ axes }: Held, { at, reach }: Touch): Point => toGrid(at, axes, stepOf(reach))

/** What shows why a point is taken. */
export const snapMarks = ({ at, to, guides }: Snap): Overlay[] => [
  ...guides.map(([a, b]): Overlay => ({ kind: 'line', points: [a, b], closed: false, look: 'guide' })),
  ...(to ? [{ kind: 'snap', at, to } satisfies Overlay] : []),
]
