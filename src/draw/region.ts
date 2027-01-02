import type { Point } from '../core/types'
import { boxesMeet, boxOf, contains, isSame, type Box, type Polygon } from '../plan/polygon'
import { within } from '../shapes/within'

/** Lines closer than this are the same line, in metres. */
const NEAR = 1e-5
/** The arrangement joins points that are 1e-7 apart. Seen a hundred times smaller, points up to NEAR are joined. */
const SHRUNK = 0.01

/** The outline of several polygons taken together, less others. Polygons that touch become one. */
export const region = (polygons: readonly Polygon[], without: readonly Polygon[] = []): Polygon[] =>
  groupsOf(polygons, without).flatMap((group) => {
    const key = [group.own.length, group.less.length, ...Object.values(group.box)].join(' ')
    const before = known.get(key)
    if (before && areSame(before.own, group.own) && areSame(before.less, group.less)) return before.made
    const made = outline(group)
    known.delete(key)
    known.set(key, { ...group, made })
    if (known.size > KEPT) known.delete(known.keys().next().value!)
    return made
  })

/** Polygons that may touch each other, each with what is around it, and what is taken from them. */
interface Group { own: Polygon[]; boxes: Box[]; less: Polygon[]; box: Box }

/** After a change, most groups are what they were: only the part of a drawing where something moved is made again. */
const known = new Map<string, Group & { made: Polygon[] }>()
const KEPT = 500

const areSame = (a: readonly Polygon[], b: readonly Polygon[]): boolean => a.every((one, i) => isSame(one, b[i]!))

function groupsOf(polygons: readonly Polygon[], without: readonly Polygon[]): Group[] {
  let groups: Group[] = []
  for (const polygon of polygons) {
    const box = boxOf(polygon.outer)
    const [near, far]: [Group[], Group[]] = [[], []]
    for (const group of groups) (boxesMeet(group.box, box, NEAR) ? near : far).push(group)
    groups = [...far, {
      own: [...near.flatMap(({ own }) => own), polygon], boxes: [...near.flatMap(({ boxes }) => boxes), box], less: [],
      box: near.reduce((all, group) => around(all, group.box), box),
    }]
  }
  // Only what reaches one of its polygons is taken from a group: a door that moves in a partition leaves the layers of the façades as they were.
  for (const polygon of without) {
    const box = boxOf(polygon.outer)
    for (const group of groups) if (boxesMeet(group.box, box, NEAR) && group.boxes.some((own) => boxesMeet(own, box, NEAR))) group.less.push(polygon)
  }
  return groups
}

const around = (a: Box, b: Box): Box =>
  ({ minX: Math.min(a.minX, b.minX), minY: Math.min(a.minY, b.minY), maxX: Math.max(a.maxX, b.maxX), maxY: Math.max(a.maxY, b.maxY) })

function outline({ own, less }: Group): Polygon[] {
  const small = [own, less].map((set) => set.map((polygon) => scaled(polygon, SHRUNK)))
  return within(small, ([all, taken]) => all! > 0 && taken === 0).map((polygon) => scaled(polygon, 1 / SHRUNK))
}

const scaled = ({ outer, holes }: Polygon, by: number): Polygon => {
  const ring = (points: Point[]) => points.map(([x, y]): Point => [x * by, y * by])
  return { outer: ring(outer), holes: holes.map(ring) }
}

export const ringsOf = ({ outer, holes }: Polygon): Point[][] => [outer, ...holes]

/**
 * The parts of a line that are inside one of the polygons, edges included, or the parts that are outside all of them.
 * `nearness` is how far from an edge a line still runs along it, in the unit of the points.
 */
export function partsOf(points: readonly Point[], polygons: readonly Polygon[], side: 'inside' | 'outside', nearness = NEAR): Point[][] {
  const around = boxOf(points)
  const near = polygons.filter((polygon) => boxesMeet(around, boxOf(polygon.outer), nearness))
  const parts: Point[][] = []
  for (let i = 1; i < points.length; i++) {
    const from = points[i - 1]!
    const to = points[i]!
    const stops = [0, ...near.flatMap((polygon) => ringsOf(polygon).flatMap((ring) => meetings(from, to, ring, nearness))), 1].sort((a, b) => a - b)
    /** The part that ends on this side of the line. */
    let straightOn: Point[] | undefined
    const at = (t: number): Point => (t === 0 ? from : t === 1 ? to : [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t])
    const length = Math.hypot(to[0] - from[0], to[1] - from[1])
    for (let k = 1; k < stops.length; k++) {
      const [start, end] = [stops[k - 1]!, stops[k]!]
      if ((end - start) * length <= nearness) continue
      const isInside = near.some((polygon) => contains(polygon, at((start + end) / 2), nearness))
      if (isInside !== (side === 'inside')) continue
      const [a, b] = [at(start), at(end)]
      const last = parts.at(-1)
      const before = last?.at(-1)
      if (!last || !before || Math.hypot(before[0] - a[0], before[1] - a[1]) > nearness) parts.push([a, b])
      else if (straightOn === last) last[last.length - 1] = b
      else last.push(b)
      straightOn = parts.at(-1)
    }
  }
  return parts
}

/** Where a ring crosses a segment or runs along it, between 0 and 1 along it. */
function meetings(from: Point, to: Point, ring: readonly Point[], nearness: number): number[] {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]]
  const length = Math.hypot(dx, dy)
  if (length === 0) return []
  const sides = ring.map(([x, y]) => (dx * (y - from[1]) - dy * (x - from[0])) / length)
  const found: number[] = []
  const add = (x: number, y: number) => {
    const t = ((x - from[0]) * dx + (y - from[1]) * dy) / (length * length)
    if (t > 0 && t < 1) found.push(t)
  }
  ring.forEach(([x, y], i) => {
    const [bx, by] = ring[(i + 1) % ring.length]!
    const [a, b] = [sides[i]!, sides[(i + 1) % ring.length]!]
    // A side that is near in the middle of a part is at most twice as far where it ends.
    if (Math.abs(a) <= 2 * nearness) add(x, y)
    if (Math.abs(a) > NEAR && Math.abs(b) > NEAR && a > 0 !== b > 0) add(x + ((bx - x) * a) / (a - b), y + ((by - y) * a) / (a - b))
  })
  return found
}
