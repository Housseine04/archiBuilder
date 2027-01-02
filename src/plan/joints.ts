import { lazy } from '../core/memo'
import type { Point } from '../core/types'
import { endsOf, free, outlineOf, piecesOf, stopAt, widthOf, type Body, type Piece, type Stop } from './body'
import { boxesMeet, boxOf, contains, distanceTo, type Box, type Polygon } from './polygon'
import { leaveTogether, seamBetween } from './seam'
import type { End } from './strip'

/** An end that lies this close to another wall, or to another end, is joined to it: less than any gap left on purpose. */
const REACH = 0.01
/** Walls are drawn this much too long before they are cut. */
const MARGIN = 0.001
/** How far a wall may be made longer to meet the wall it stops at, compared with its thickness. */
const LONGEST = 3

/** How one end of a wall meets the others. */
export type Joint =
  | { kind: 'free' }
  /** Mitred with one other end. */
  | { kind: 'mitre'; body: number; side: 0 | 1 }
  /** Stops at the face of other walls. */
  | { kind: 'stop'; on: number[] }

interface Place {
  body: number
  side: 0 | 1
  end: End
  /** The other walls this end lies on. */
  on: number[]
}

export function joinWalls(bodies: Body[]): Array<[Joint, Joint]> {
  const joints = bodies.map((): [Joint, Joint] => [{ kind: 'free' }, { kind: 'free' }])
  const whole = bodies.map((body) => outlineOf(piecesOf(body, free, free)))
  const boxes = whole.map((polygon) => boxOf(polygon.outer))
  const places = bodies.flatMap((body, index) =>
    endsOf(body).map((end, side): Place => {
      const box = boxOf([end.at])
      const on = whole.flatMap((polygon, other) => {
        if (other === index || !boxesMeet(boxes[other]!, box, REACH)) return []
        return contains(polygon, end.at, REACH) ? [other] : []
      })
      return { body: index, side: side as 0 | 1, end, on }
    }),
  )

  const nodes = nodesOf(places, bodies)
  /** Whether a wall leads from here to the end of another one, no further than they are thick: the other one ends there and does not pass here. */
  const endsBeside = (node: Place[], other: number) => node.some(({ body, side, end }) => {
    const far = nodes.get(places[2 * body + 1 - side]!)!.find((place) => place.body === other)
    return far !== undefined && gapBetween(far.end, end) <= widthOf(bodies[body]!) + widthOf(bodies[other]!)
  })
  for (const node of new Set(nodes.values())) {
    const here = new Set(node.map((place) => place.body))
    const through = [...new Set(node.flatMap((place) => place.on))].filter((body) => !here.has(body) && !endsBeside(node, body))
    const pair = through.length === 0 ? bestPair(node, bodies) : undefined
    if (pair) {
      const [a, b] = pair
      joints[a.body]![a.side] = { kind: 'mitre', body: b.body, side: b.side }
      joints[b.body]![b.side] = { kind: 'mitre', body: a.body, side: a.side }
    }
    const on = pair ? [...new Set(pair.map((place) => place.body))] : through
    for (const place of node) {
      const others = on.filter((body) => body !== place.body)
      if (others.length > 0 && !pair?.includes(place)) joints[place.body]![place.side] = { kind: 'stop', on: others }
    }
  }
  stopAtCorners(places, bodies, joints)
  return joints
}

/** The outside of a corner is only there once its two walls are mitred: an end that lies in it stops at both of them. */
function stopAtCorners(places: Place[], bodies: Body[], joints: Array<[Joint, Joint]>): void {
  const loose = places.filter(({ body, side }) => joints[body]![side].kind === 'free')
  if (loose.length === 0) return
  const mitred = lazy(() => {
    const ends = bodies.map(endsOf)
    return bodies.map((body, i) => outlineOf(piecesOf(body, mitreOf(ends, joints, i, 0), mitreOf(ends, joints, i, 1))))
  })
  const corners = places.flatMap(({ body, side, end }) => {
    const joint = joints[body]![side]
    return joint.kind === 'mitre' ? [{ on: [...new Set([body, joint.body])], at: end.at, reach: LONGEST * (widthOf(bodies[body]!) + widthOf(bodies[joint.body]!)) }] : []
  })
  const stops = loose.flatMap(({ body, side, end: { at } }) => {
    const corner = corners.find(({ on, at: [x, y], reach }) =>
      !on.includes(body) && Math.hypot(x - at[0], y - at[1]) <= reach && contains(mitred()[on[0]!]!, at, REACH))
    return corner ? [{ body, side, on: corner.on }] : []
  })
  for (const { body, side, on } of stops) joints[body]![side] = { kind: 'stop', on }
}

/** What cuts the end of a wall that is mitred with another one. */
function mitreOf(ends: Array<readonly [End, End]>, joints: Array<[Joint, Joint]>, body: number, side: 0 | 1): Stop {
  const joint = joints[body]![side]
  if (joint.kind !== 'mitre') return free
  const mine = ends[body]![side]
  const other = ends[joint.body]![joint.side]
  // The same order for both walls, so that both get the same seam to the last digit.
  const first = body < joint.body || (body === joint.body && side === 0)
  const seam = first ? seamBetween(mine, other) : seamBetween(other, mine)
  return seam ? stopAt(mine, seam) : free
}

/**
 * Groups the ends that meet: at the same point, or each lying on the wall of the other. In the second case both ends of
 * a wall never meet in one group: a wall shorter than it is thick still has two corners.
 */
function nodesOf(places: Place[], bodies: Body[]): Map<Place, Place[]> {
  const nodes = new Map(places.map((place) => [place, [place]]))
  const join = (a: Place, b: Place) => {
    if (nodes.get(a) === nodes.get(b)) return
    const joined = [...nodes.get(a)!, ...nodes.get(b)!]
    for (const place of joined) nodes.set(place, joined)
  }
  const pairs = places.flatMap((a, i) => places.slice(i + 1).flatMap((b): [Place, Place][] => {
    const gap = gapBetween(a.end, b.end)
    if (gap <= REACH) join(a, b)
    else if (a.on.includes(b.body) && b.on.includes(a.body) && gap <= widthOf(bodies[a.body]!) + widthOf(bodies[b.body]!)) return [[a, b]]
    return []
  }))
  for (const [a, b] of pairs) {
    const here = nodes.get(a)!
    if (!nodes.get(b)!.some((other) => here.some((place) => place.body === other.body))) join(a, b)
  }
  return nodes
}

const gapBetween = (a: End, b: End) => Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1])

/** The two ends that form the corner: those of the highest walls, so that nothing is left open above a low one. The others stop at it. */
function bestPair(node: Place[], bodies: Body[]): [Place, Place] | undefined {
  const pairs: Array<{ pair: [Place, Place]; rank: number[] }> = []
  const heights = node.map((place) => bodies[place.body]!.height)
  const areHeightsKnown = !heights.includes(undefined)
  node.forEach((a, i) => {
    for (const b of node.slice(i + 1)) {
      if (leaveTogether(a.end, b.end)) continue
      const [x, y] = [bodies[a.body]!, bodies[b.body]!]
      const straight = -(a.end.direction[0] * b.end.direction[0] + a.end.direction[1] * b.end.direction[1])
      const rank = [
        a.body === b.body ? 1 : 0,
        areHeightsKnown ? Math.min(x.height!, y.height!) : 0,
        Math.min(widthOf(x), widthOf(y)),
        sameLayers(a.end, b.end) ? 1 : 0,
        straight,
        Math.max(widthOf(x), widthOf(y)),
      ]
      pairs.push({ pair: [a, b], rank })
    }
  })
  let best = pairs[0]
  for (const other of pairs) {
    const k = other.rank.findIndex((value, at) => Math.abs(value - best!.rank[at]!) > 1e-6)
    if (k >= 0 && other.rank[k]! > best!.rank[k]!) best = other
  }
  return best?.pair
}

function sameLayers(a: End, b: End): boolean {
  const last = b.offsets.length - 1
  if (a.offsets.length - 1 !== last) return false
  return a.offsets.every((o, k) => Math.abs(a.offsets[0]! - o - (b.offsets[last - k]! - b.offsets[last]!)) < 1e-6)
}

interface StoppedEnd {
  body: number
  side: 0 | 1
  on: number[]
  /** The area where the wall runs into the walls it stops at, and a little before. */
  mouth: Box
  /** How much longer the wall must be to meet them over its whole thickness. */
  beyond: number
}

/** The shape of every wall, joined to the others and never entering them. */
export function shapesOf(bodies: Body[], joints: Array<[Joint, Joint]>): Piece[][] {
  const ends = bodies.map(endsOf)
  const stops = bodies.map((_, body): [Stop, Stop] => [mitreOf(ends, joints, body, 0), mitreOf(ends, joints, body, 1)])
  const pieces = bodies.map((body, i) => piecesOf(body, ...stops[i]!))
  const outlines = pieces.map(outlineOf)
  const boxes = outlines.map((outline) => boxOf(outline.outer))

  const stopping = joints.flatMap((pair, body) =>
    pair.flatMap((joint, side): StoppedEnd[] => {
      if (joint.kind !== 'stop') return []
      const shapes = joint.on.map((other) => outlines[other]!)
      const leftOut = Math.max(...[body, ...joint.on].map((one) => bodies[one]!.leftOut))
      return [{ body, side: side as 0 | 1, on: joint.on, ...mouthOf(ends[body]![side]!, shapes, leftOut) }]
    }),
  )
  /** Of two walls that stop in the same place, the thicker one goes first. */
  const comesFirst = (a: number, b: number) => {
    const difference = widthOf(bodies[a]!) - widthOf(bodies[b]!)
    return Math.abs(difference) > 1e-6 ? difference > 0 : bodies[a]!.id < bodies[b]!.id
  }
  const stoppingOf = bodies.map((_, body) => stopping.filter((other) => other.body === body))
  const rivals = (end: StoppedEnd, body: number) => stoppingOf[body]!.filter((other) => boxesMeet(other.mouth, end.mouth, MARGIN))
  /** The walls an end lies on, and those it would run into close to them, when it is the one to give way. */
  const obstaclesOf = (end: StoppedEnd) =>
    bodies.flatMap((_, other) => {
      if (end.on.includes(other)) return [other]
      if (other === end.body) return []
      const others = rivals(end, other)
      if (others.some((rival) => rival.on.includes(end.body) || !comesFirst(other, end.body))) return []
      const isThere = others.length > 0 || (boxesMeet(boxes[other]!, end.mouth, MARGIN) && reaches(outlines[other]!, end.mouth))
      return isThere ? [other] : []
    })

  const obstacles = new Map(stopping.map((end) => [end, obstaclesOf(end)]))

  /** Walls with an end cut since their outline was last worked out. */
  const changed = new Set<number>()
  const current = (body: number): Polygon => {
    if (changed.delete(body)) {
      pieces[body] = piecesOf(bodies[body]!, ...stops[body]!)
      outlines[body] = outlineOf(pieces[body]!)
    }
    return outlines[body]!
  }
  // An end is cut after the ends it gives way to. When walls stop at each other in a ring, the first meets an uncut end.
  const seen = new Set<StoppedEnd>()
  const finish = (end: StoppedEnd) => {
    if (seen.has(end)) return
    seen.add(end)
    const others = obstacles.get(end)!
    for (const other of others) rivals(end, other).forEach(finish)
    stops[end.body]![end.side] = { lines: [], obstacles: others.map(current), beyond: end.beyond }
    changed.add(end.body)
  }
  stopping.forEach(finish)
  bodies.forEach((_, body) => current(body))
  return pieces
}

/** Looks from the end of the path towards the wall and away from it, along both faces. */
function mouthOf(end: End, shapes: Polygon[], leftOut: number): Pick<StoppedEnd, 'mouth' | 'beyond'> {
  const back: Point = [-end.direction[0], -end.direction[1]]
  const longest = LONGEST * (widthOf(end) + leftOut)
  let behind = 0
  const corners: Point[] = []
  const left = end.offsets[0]!
  const right = end.offsets.at(-1)!
  // The middle counts when the wall meets the hollow side of a curve.
  for (const offset of [left, (left + right) / 2, right]) {
    const at: Point = [end.at[0] + end.normal[0] * offset, end.at[1] + end.normal[1] * offset]
    const around = shapes.filter((shape) => contains(shape, at, -1e-6))
    const ahead = widthOf(end) + Math.max(0, ...around.map((shape) => distanceTo(shape, at, end.direction)))
    corners.push(at, [at[0] + end.direction[0] * ahead, at[1] + end.direction[1] * ahead])
    if (around.length > 0) continue
    const needed = Math.min(...shapes.map((shape) => distanceTo(shape, at, back)))
    if (needed <= longest) behind = Math.max(behind, needed + MARGIN)
  }
  for (const corner of corners.slice()) corners.push([corner[0] + back[0] * behind, corner[1] + back[1] * behind])
  return { mouth: boxOf(corners), beyond: behind }
}

/** Whether a polygon has a part in a box. */
function reaches(polygon: Polygon, box: Box): boolean {
  if (contains(polygon, [(box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2])) return true
  return [polygon.outer, ...polygon.holes].some((ring) =>
    ring.some((b, i) => {
      const a = ring[(i || ring.length) - 1]!
      let from = 0
      let to = 1
      for (const [start, step, low, high] of [
        [a[0], b[0] - a[0], box.minX - MARGIN, box.maxX + MARGIN],
        [a[1], b[1] - a[1], box.minY - MARGIN, box.maxY + MARGIN],
      ] as const) {
        if (step === 0) {
          if (start < low || start > high) return false
          continue
        }
        const s = (low - start) / step
        const t = (high - start) / step
        from = Math.max(from, Math.min(s, t))
        to = Math.min(to, Math.max(s, t))
      }
      return from <= to
    }),
  )
}
