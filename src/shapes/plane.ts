import type { Point } from '../core/types'
import { cut, sortByAngle, startOf, type Net } from '../plan/arrangement'
import { boxOf, signedArea, type Box } from '../plan/polygon'

/** A side that is moved less than this by the points that are joined stays straight. They are joined from 1e-7 apart. */
const STRAIGHT = 2e-9
/** Lines with a side that is moved are cut again. Where points keep each other from being joined, it ends once all is seen a little smaller. */
const SMALLER = 0.75
const PATIENCE = 4
const ROUNDS = 40

/** What lies between lines. Edge e can be followed in two ways, 2e and 2e + 1, each with a place on its left. */
export interface Place {
  /** The ways along its limit. */
  ways: number[]
  ring: Point[]
  box: Box
  /** Negative for the place around lines that hang together. */
  area: number
}

/** The plane cut along closed lines. The lines only meet at their ends. */
export interface Plane {
  places: Place[]
  /** The place on the left of each way. */
  onLeft: number[]
  /** The rings that each edge is a side of: twice when it goes there and back. */
  ringsAlong: number[][]
  /** The places that hang together: the one around them first, and the largest group first. */
  groups: number[][]
  /** What lies between some of the edges only. */
  between(isLine: (edge: number) => boolean): Place[]
}

/** A side of some rings. */
interface Side {
  from: Point
  to: Point
  rings: number[]
}

export function planeOf(rings: readonly Point[][]): Plane {
  let sides = rings.flatMap((ring, i) => ring.map((to, k): Side => ({ from: ring.at(k - 1)!, to, rings: [i] })))
  for (let round = 1, size = 1; ; round++) {
    // The corners go first, each alone. Sides that share one still share it, whatever it is joined to.
    const corners = new Set(sides.flatMap(({ from, to }) => [from, to]))
    const net = cut([
      ...Array.from(corners, (corner) => ({ points: [corner], closed: false })),
      ...sides.map(({ from, to }, owner) => ({ points: [from, to], closed: false, owner })),
    ])
    const ringsAlong = net.owners.map((along) => along.flatMap((side) => sides[side]!.rings))
    if (round < ROUNDS && isBent(net, sides)) {
      const smaller = round % PATIENCE === 0 ? SMALLER : 1
      size *= smaller
      const points = net.xs.map((x, corner): Point => [x * smaller, net.ys[corner]! * smaller])
      sides = ringsAlong.map((along, e) => ({ from: points[net.from[e]!]!, to: points[net.to[e]!]!, rings: along }))
      continue
    }
    sortByAngle(net)
    const points = net.xs.map((x, corner): Point => [x / size, net.ys[corner]! / size])
    const pointOf = (way: number) => points[startOf(net, way)]!
    const { places, onLeft } = follow(net, pointOf, () => true)
    return { places, onLeft, ringsAlong, groups: groupsOf(places, onLeft), between: (isLine) => follow(net, pointOf, isLine).places }
  }
}

/** Whether joining points that are nearly the same moved a side, which can then cross another one. */
function isBent({ xs, ys, from, to, owners }: Net, sides: readonly Side[]): boolean {
  return owners.some((along, e) => along.some((side) => {
    const { from: [x, y], to: [u, v] } = sides[side]!
    const dx = u - x
    const dy = v - y
    const reach = STRAIGHT * Math.sqrt(dx * dx + dy * dy)
    const isOff = (corner: number) => Math.abs(dx * (ys[corner]! - y) - dy * (xs[corner]! - x)) > reach
    return isOff(from[e]!) || isOff(to[e]!)
  }))
}

/** Goes around every place, along the edges that count and with the place on the left. */
function follow(net: Net, pointOf: (way: number) => Point, isLine: (edge: number) => boolean): Pick<Plane, 'places' | 'onLeft'> {
  const next: number[] = new Array(2 * net.from.length).fill(-1)
  for (const all of net.around) {
    const ways = all.filter((way) => isLine(way >> 1))
    for (let i = 0; i < ways.length; i++) next[ways[i]! ^ 1] = ways[(i || ways.length) - 1]!
  }
  const places: Place[] = []
  const onLeft: number[] = new Array(next.length).fill(-1)
  for (let first = 0; first < next.length; first++) {
    if (next[first] === -1 || onLeft[first] !== -1) continue
    const ways: number[] = []
    for (let way = first; onLeft[way] === -1; way = next[way]!) {
      onLeft[way] = places.length
      ways.push(way)
    }
    const ring = ways.map(pointOf)
    places.push({ ways, ring, box: boxOf(ring), area: signedArea(ring) })
  }
  return { places, onLeft }
}

function groupsOf(places: readonly Place[], onLeft: readonly number[]): number[][] {
  const isTaken = places.map(() => false)
  return [...places.keys()].sort((a, b) => places[a]!.area - places[b]!.area).flatMap((around) => {
    if (isTaken[around]) return []
    isTaken[around] = true
    const group = [around]
    for (const place of group) {
      for (const way of places[place]!.ways) {
        const next = onLeft[way ^ 1]!
        if (isTaken[next]) continue
        isTaken[next] = true
        group.push(next)
      }
    }
    return [group]
  })
}
