import type { Point } from '../core/types'
import { groupBy } from '../core/values'
import { cut, sortByAngle, startOf, type Net } from '../plan/arrangement'
import { boxOf, contains, signedArea, tidy, type Box, type Polygon } from '../plan/polygon'

/** Joining the points that are the same can make two lines cross again. They are cut once more, seen a little smaller, so that it ends. */
const SMALLER = 0.75
const ROUNDS = 10

/** What lies between lines. Edge e can be followed in two ways, 2e and 2e + 1, each with a place on its left. */
interface Place {
  /** The ways along its limit. */
  ways: number[]
  ring: Point[]
  box: Box
  /** Negative for the place around lines that hang together. */
  area: number
}

/** All the places between lines. */
interface Places {
  places: Place[]
  /** The place on the left of each way. */
  onLeft: number[]
}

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
  const { net, places, onLeft, groups } = mapOf(rings)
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

  /** The rings that each place is in, and the number of the region that it is a part of. */
  const isIn: Uint8Array[] = []
  const region = places.map((_, place) => place)
  for (const group of groups) {
    const host = hostOf(places, isIn, places[group[0]!]!.ring[0]!)
    isIn[group[0]!] = host === undefined ? new Uint8Array(rings.length) : isIn[host]!
    if (host !== undefined) join(region, group[0]!, host)
    for (const place of group) {
      for (const way of places[place]!.ways) {
        const next = onLeft[way ^ 1]!
        if (isIn[next]) continue
        isIn[next] = isIn[place]!.slice()
        for (const ring of net.owners[way >> 1]!) isIn[next][ring]! ^= 1
      }
    }
  }
  const isKept = isIn.map(isChosen)

  const isLimit = (edge: number) => isKept[onLeft[2 * edge]!] !== isKept[onLeft[2 * edge + 1]!]
  net.from.forEach((_, edge) => {
    if (!isLimit(edge)) join(region, onLeft[2 * edge]!, onLeft[2 * edge + 1]!)
  })
  const limits = placesOf(net, isLimit).places.flatMap(({ ways, ring, area }) => {
    const place = onLeft[ways[0]!]!
    return isKept[place] ? [{ ring, area, region: rootOf(region, place) }] : []
  })
  return [...groupBy(limits, (limit) => limit.region).values()].flatMap((around): Polygon[] => {
    const outer = around.reduce((a, b) => (b.area > a.area ? b : a))
    const [edge] = clean([outer])
    return edge ? [{ outer: edge, holes: clean(around.filter((limit) => limit !== outer)) }] : []
  })
}

/** Without the points that say nothing. What is left of the thinnest slivers is a line. */
const clean = (limits: readonly { ring: Point[] }[]): Point[][] => limits.map(({ ring }) => tidy(ring)).filter((ring) => ring.length > 2)

/**
 * Cuts the plane along closed lines. `groups` are the places that hang together: the one around them first, and the
 * largest group first.
 */
function mapOf(rings: readonly Point[][]): Places & { net: Net; groups: number[][] } {
  let net = cut(rings.map((points, owner) => ({ points, closed: true, owner })))
  for (let round = 1, size = 1; ; round++, size *= SMALLER) {
    sortByAngle(net)
    const { places, onLeft } = placesOf(net)
    const groups = groupsOf(places, onLeft)
    const corners = net.around.filter((ways) => ways.length > 0).length
    // True as long as lines only meet at their ends.
    const isFlat = corners - net.from.length + places.length === 2 * groups.length
    if (isFlat || round === ROUNDS) return { net: { ...net, xs: net.xs.map((x) => x / size), ys: net.ys.map((y) => y / size) }, places, onLeft, groups }
    const at = net.xs.map((x, corner): Point => [x * SMALLER, net.ys[corner]! * SMALLER])
    const { from, to, owners } = net
    // The corners go first, each alone. Lines that share one still share it, whatever it is joined to.
    net = cut([
      ...at.map((corner) => ({ points: [corner], closed: false })),
      ...owners.flatMap((list, e) => list.map((owner) => ({ points: [at[from[e]!]!, at[to[e]!]!], closed: false, owner }))),
    ])
  }
}

/** Follows the edges that count, with a place on the left. */
function placesOf(net: Net, counts: (edge: number) => boolean = () => true): Places {
  const next: number[] = []
  for (const all of net.around) {
    const ways = all.filter((way) => counts(way >> 1))
    ways.forEach((way, i) => {
      next[way ^ 1] = ways[(i || ways.length) - 1]!
    })
  }
  const places: Place[] = []
  const onLeft: number[] = []
  for (let first = 0; first < next.length; first++) {
    if (next[first] === undefined || onLeft[first] !== undefined) continue
    const ways: number[] = []
    for (let way = first; onLeft[way] === undefined; way = next[way]!) {
      onLeft[way] = places.length
      ways.push(way)
    }
    const ring = ways.map((way): Point => [net.xs[startOf(net, way)]!, net.ys[startOf(net, way)]!])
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

/** The place in which a point of other lines is, among those that are known. Undefined outside of them all. */
function hostOf(places: readonly Place[], known: readonly unknown[], at: Point): number | undefined {
  let best: number | undefined
  places.forEach(({ ring, box, area }, place) => {
    if (!known[place] || area <= 0 || (best !== undefined && places[best]!.area <= area)) return
    if (at[0] < box.minX || at[0] > box.maxX || at[1] < box.minY || at[1] > box.maxY) return
    if (contains({ outer: ring, holes: [] }, at)) best = place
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
