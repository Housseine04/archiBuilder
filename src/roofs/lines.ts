import type { Point } from '../core/types'
import { createNet, distance, dot, leftOf, unit } from './net'
import { cutAt } from './rise'
import { heightOn } from './slopes'
import type { LineKind, Plane, RoofLine, Spot, Surface } from './types'

/** Heights closer than this are the same. */
const LEVEL = 1e-5

/** The lines that one sees on a surface: where its planes meet, and its edges. */
export function linesOf(surface: Surface): RoofLine[] {
  const net = createNet()
  const edges = surface.flatMap((plane) => [plane.polygon.outer, ...plane.polygon.holes].flatMap((ring) =>
    ring.map((point, i) => ({ from: net.id(point), to: net.id(ring[(i + 1) % ring.length]!), plane }))))
  const spots = net.points.map((_, i) => i)
  const pieces = edges.flatMap(({ from, to, plane }) => cutAt(net.points, spots, from, to).map((piece) => ({ ...piece, plane })))
  const known = new Map(pieces.map(({ from, to, plane }) => [`${from} ${to}`, plane]))
  return pieces.flatMap(({ from, to, plane }): RoofLine[] => {
    const [a, b] = [net.points[from]!, net.points[to]!]
    const on = (one: Plane): [Spot, Spot] => [[...a, heightOn(one, a)], [...b, heightOn(one, b)]]
    const line = (kind: LineKind, one: Plane): RoofLine => ({ kind, from: on(one)[0], to: on(one)[1] })
    const other = known.get(`${to} ${from}`)
    if (!other) return [line(isLevel(plane, a, b) && risesFrom(plane, a, b) > 0 ? 'eaves' : 'verge', plane)]
    if (from > to) return []
    const gaps = [a, b].map((point) => Math.abs(heightOn(plane, point) - heightOn(other, point)))
    return Math.max(...gaps) > LEVEL ? [line('step', plane), line('step', other)] : [line(kindOf(plane, other, a, b), plane)]
  })
}

const isLevel = (plane: Plane, a: Point, b: Point) => Math.abs(heightOn(plane, a) - heightOn(plane, b)) < 1e-6 * distance(a, b)

/** How much a plane goes up for each metre away from a line, on its left. */
const risesFrom = (plane: Plane, a: Point, b: Point) => dot(plane.rise, leftOf(unit(a, b)))

function kindOf(left: Plane, right: Plane, a: Point, b: Point): LineKind {
  const [onLeft, onRight] = [risesFrom(left, a, b), -risesFrom(right, a, b)]
  if (onLeft + onRight > 0) return onLeft < 0 || onRight < 0 ? (isLevel(left, a, b) ? 'break' : 'valley') : 'valley'
  if (!isLevel(left, a, b)) return 'hip'
  return onLeft < 0 && onRight < 0 ? 'ridge' : 'break'
}
