import type { Point } from '../core/types'
import { groupBy } from '../core/values'
import { contains, tidy, type Polygon } from '../plan/polygon'
import { planeOf, type Place } from './plane'

/**
 * The places where something is so, when it depends only on how many polygons of each set a place is in.
 *
 * Nothing is looked at beside the lines, where another line may be nearer than one looks. Crossing a line is going into
 * its polygon or out of it, and that says it for every place, from one to the next. So every limit that comes out is
 * closed, however thin a part is.
 */
export function within(sets: readonly (readonly Polygon[])[], isSo: (counts: readonly number[]) => boolean): Polygon[] {
  const polygons = sets.flatMap((list, set) => list.map(({ outer, holes }) => ({ set, rings: [outer, ...holes] })))
  const rings = polygons.flatMap((polygon) => polygon.rings)
  const { places, onLeft, ringsAlong, groups, between } = planeOf(rings)
  const isChosen = (isIn: Uint8Array): boolean => {
    const counts = sets.map(() => 0)
    let ring = 0
    for (const polygon of polygons) {
      const end = ring + polygon.rings.length
      let isInside = isIn[ring] === 1
      while (++ring < end) if (isIn[ring] === 1) isInside = false
      if (isInside) counts[polygon.set]!++
    }
    return isSo(counts)
  }

  /** The rings that each place is in, and a number for the region that it is a part of. */
  const isIn: Uint8Array[] = []
  const region = places.map((_, place) => place)
  for (const group of groups) {
    const around = group[0]!
    const host = hostOf(places, isIn, places[around]!.ring[0]!)
    isIn[around] = host === undefined ? new Uint8Array(rings.length) : isIn[host]!
    if (host !== undefined) join(region, around, host)
    for (const place of group) {
      for (const way of places[place]!.ways) {
        const next = onLeft[way ^ 1]!
        if (isIn[next]) continue
        isIn[next] = isIn[place]!.slice()
        for (const ring of ringsAlong[way >> 1]!) isIn[next][ring]! ^= 1
      }
    }
  }
  const isKept = isIn.map(isChosen)

  const isLimit = (edge: number) => isKept[onLeft[2 * edge]!] !== isKept[onLeft[2 * edge + 1]!]
  ringsAlong.forEach((_, edge) => {
    if (!isLimit(edge)) join(region, onLeft[2 * edge]!, onLeft[2 * edge + 1]!)
  })
  const limits = between(isLimit).filter(({ ways }) => isKept[onLeft[ways[0]!]!])
  return [...groupBy(limits, ({ ways }) => rootOf(region, onLeft[ways[0]!]!)).values()].flatMap((around): Polygon[] => {
    const outer = around.reduce((a, b) => (b.area > a.area ? b : a))
    const [edge] = clean([outer])
    return edge ? [{ outer: edge, holes: clean(around.filter((limit) => limit !== outer)) }] : []
  })
}

/** Without the points that say nothing. What is left of the thinnest slivers is a line. */
const clean = (limits: readonly Place[]): Point[][] => limits.map(({ ring }) => tidy(ring)).filter((ring) => ring.length > 2)

/** The smallest place around a point of other lines, among those that are known. Undefined outside of them all. */
function hostOf(places: readonly Place[], known: readonly unknown[], [x, y]: Point): number | undefined {
  let best: number | undefined
  places.forEach(({ ring, box, area }, place) => {
    if (!known[place] || area <= 0 || (best !== undefined && places[best]!.area <= area)) return
    if (x >= box.minX && x <= box.maxX && y >= box.minY && y <= box.maxY && contains({ outer: ring, holes: [] }, [x, y])) best = place
  })
  return best
}

function rootOf(parent: number[], one: number): number {
  let root = one
  while (parent[root] !== root) root = parent[root] = parent[parent[root]!]!
  return root
}

function join(parent: number[], one: number, other: number): void {
  parent[rootOf(parent, one)] = rootOf(parent, other)
}
