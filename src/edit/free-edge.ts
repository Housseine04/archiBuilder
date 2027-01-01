import type { Height, Id, Point, Project } from '../core/types'
import { find, heightOf } from '../core/values'
import type { Polygon } from '../plan'
import { boxesMeet, boxOf, contains } from '../plan/polygon'
import { RAILING } from '../shapes/display'
import { ARRIVAL, JOINED, SHORTEST_WALL } from './limits'
import { cleaned, cross, dot, from as going, gap, leftOf, minus, nearest, nearestOn, towards } from './plane'
import { halfWidth, isNear, sidesOf, type Scene } from './scene'

type Span = [from: number, to: number]

/**
 * The part of the edge of a floor around a point that no wall, no other floor and no railing stands along, and where no stair arrives.
 * A railing there is just inside the floor.
 */
export function freeEdge(scene: Scene, at: Point): [Point, Point] | null {
  const placed = scene.placed.flatMap(({ id, type, body }) => (type === 'slab' && body ? [{ id, body }] : []))
  const slabs = placed.map(({ body }) => body)
  const found = nearest(placed.flatMap(({ id, body: slab }) => sidesOf(slab, id).filter(({ box }) => isNear(box, at, JOINED)).map((edge) => ({ ...edge, slab }))),
    JOINED, ({ from, to }) => nearestOn(at, from, to).gap)
  if (!found) return null
  const { from, to, slab, owner } = found
  const [length, direction, here] = [gap(from, to), towards(from, to), nearestOn(at, from, to).along]
  const half = RAILING.rail.width / 2
  // A floor is on the left of its edges.
  const aside = (along: number, by: number) => going(going(from, direction, along), leftOf(direction), by)
  const [inside, outside] = [aside(0, half), aside(0, -half)]
  const box = boxOf([inside, outside, aside(length, half), aside(length, -half)])
  const near = (polygons: Iterable<Polygon>) => [...polygons].filter(({ outer }) => boxesMeet(boxOf(outer), box))

  const taken = [
    ...near(scene.outlines().values()).flatMap((wall) => [inside, outside].flatMap((start) => spansIn(wall, start, direction, length))),
    ...near(slabs).filter((other) => other !== slab).flatMap((other) => spansIn(other, outside, direction, length)),
    ...scene.placed.filter(({ type }) => type === 'railing').flatMap(({ line }) => line.slice(1).flatMap((end, i): Span[] => {
      const [a, b] = [line[i]!, end].map((one) => ({ along: dot(minus(one, from), direction), aside: cross(direction, minus(one, from)) })) as [Place, Place]
      const isBeside = [a, b].every((one) => Math.abs(one.aside) <= 2 * half)
      return isBeside ? [[Math.min(a.along, b.along), Math.max(a.along, b.along)]] : []
    })),
    ...waysTo(scene.project, owner).flatMap(({ end, half }): Span[] => {
      const along = dot(minus(end, from), direction)
      return Math.abs(cross(direction, minus(end, from))) <= ARRIVAL ? [[along - half, along + half]] : []
    }),
  ]
  if (taken.some(([start, end]) => here >= start && here <= end)) return null
  const start = Math.max(0, ...taken.filter(([, end]) => end < here).map(([, end]) => end))
  const end = Math.min(length, ...taken.filter(([first]) => first > here).map(([first]) => first))
  return end - start < SHORTEST_WALL ? null : [cleaned(aside(start, half)), cleaned(aside(end, half))]
}

/** Where the stairs start or arrive at the height of a floor, with half their width. */
function waysTo(project: Project, slab: Id): Array<{ end: Point; half: number }> {
  const floor = find(project.elements, slab)
  const height = floor?.type === 'slab' ? heightOf(project, floor.top) : undefined
  if (height === undefined) return []
  const isHere = (one: Height) => Math.abs((heightOf(project, one) ?? Infinity) - height) <= JOINED
  return Object.values(project.elements).flatMap((stair) => {
    const half = stair.type === 'stair' ? halfWidth(project, stair) : undefined
    if (stair.type !== 'stair' || half === undefined) return []
    const { points } = stair.path
    return [...(isHere(stair.from) ? [points[0]!] : []), ...(isHere(stair.to) ? [points.at(-1)!] : [])].map((end) => ({ end, half }))
  })
}

interface Place {
  along: number
  aside: number
}

/** The stretches of a line that are inside a polygon, as distances from its start. */
function spansIn(polygon: Polygon, from: Point, direction: Point, length: number): Span[] {
  const cuts = [0, length]
  for (const { from: a, to: b } of sidesOf(polygon, '')) {
    const [p, q] = [cross(direction, minus(a, from)), cross(direction, minus(b, from))]
    if (p > 0 === q > 0) continue
    const along = dot(minus(a, from), direction) + (dot(minus(b, a), direction) * p) / (p - q)
    if (along > 0 && along < length) cuts.push(along)
  }
  cuts.sort((a, b) => a - b)
  return cuts.slice(1).flatMap((end, i): Span[] => {
    const start = cuts[i]!
    return end - start > 1e-6 && contains(polygon, going(from, direction, (start + end) / 2)) ? [[start, end]] : []
  })
}
