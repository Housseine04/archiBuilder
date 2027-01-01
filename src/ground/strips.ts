import type { Point } from '../core/types'
import { contains, signedArea, tidy, type Polygon } from '../plan/polygon'

/** What stands in the ground is not drawn when it is thinner than this, in metres: such a gap comes from rounded points. */
const THIN = 3e-4
/** Distances along a line closer than this are one, in metres. */
export const SAME = 1e-6

/** A height that changes evenly along a line in plan. */
export interface Slope {
  from: readonly [distance: number, height: number]
  to: readonly [distance: number, height: number]
}

/** What lies between two slopes that have the same ends. */
export interface Band {
  low: Slope
  high: Slope
}

export const levelAt = ({ from: [a, za], to: [b, zb] }: Slope, distance: number) => za + ((zb - za) * (distance - a)) / (b - a)

/** A level line over or under a slope. */
export const levelled = ({ from, to }: Slope, height: number): Slope => ({ from: [from[0], height], to: [to[0], height] })

/** The places where slopes start, end and cross, in order. */
export function stopsOf(slopes: readonly Slope[]): number[] {
  const stops = slopes.flatMap(({ from, to }) => [from[0], to[0]])
  slopes.forEach((one, i) => slopes.slice(i + 1).forEach((other) => {
    const [start, end] = [Math.max(one.from[0], other.from[0]), Math.min(one.to[0], other.to[0])]
    if (end - start < SAME) return
    const [a, b] = [levelAt(one, start) - levelAt(other, start), levelAt(one, end) - levelAt(other, end)]
    if (a * b < 0) stops.push(start + ((end - start) * a) / (a - b))
  }))
  return stops.toSorted((a, b) => a - b).filter((at, i, all) => i === 0 || at - all[i - 1]! > SAME)
}

/** The heights of two slopes, at the left and at the right side of a strip. */
type Span = readonly [low: readonly [left: number, right: number], high: readonly [left: number, right: number]]

/**
 * The outline of several bands taken together, less others. They are cut into upright strips in which no two slopes cross, so that no
 * part is too small to be worked out.
 */
export function outlined(bands: readonly Band[], without: readonly Band[] = []): Polygon[] {
  const all = [...bands, ...without]
  const stops = stopsOf(all.flatMap(({ low, high }) => [low, high]))
  const places = all.flatMap(({ low }) => [low.from[0], low.to[0]]).sort((a, b) => a - b).reduce<number[]>((kept, at) =>
    (kept.length > 0 && at - kept.at(-1)! < THIN ? kept : [...kept, at]), [])
  const place = (at: number) => places.find((one) => Math.abs(one - at) < THIN) ?? at

  const sides = new Sides()
  let before: Span[] = []
  for (let i = 1; i < stops.length; i++) {
    const [start, end] = [stops[i - 1]!, stops[i]!]
    const [left, right] = [place(start), place(end)]
    if (right <= left) continue
    const here = (list: readonly Band[]) => list.filter(({ low }) => low.from[0] < (start + end) / 2 && low.to[0] > (start + end) / 2)
      .map(({ low, high }): Span => [[levelAt(low, start), levelAt(low, end)], [levelAt(high, start), levelAt(high, end)]])
    const spans = here(without).reduce(less, here(bands).reduce<Span[]>((sum, span) => [...less(sum, span), span], []))
      .map(rounded).filter(([low, high]) => high[0] - low[0] > THIN || high[1] - low[1] > THIN)
    for (const [low, high] of spans) {
      sides.add([left, low[0]], [right, low[1]])
      sides.add([right, high[1]], [left, high[0]])
    }
    addUpright(sides, left, before.map(([low, high]) => [low[1], high[1]]), spans.map(([low, high]) => [low[0], high[0]]))
    before = spans
  }
  if (before.length > 0) addUpright(sides, place(stops.at(-1)!), before.map(([low, high]) => [low[1], high[1]]), [])
  return polygonsOf(sides.rings())
}

const middleOf = ([left, right]: readonly [number, number]) => (left + right) / 2

/** What is left of some spans without another one. */
const less = (spans: Span[], [low, high]: Span): Span[] => spans.flatMap(([from, to]): Span[] => {
  if (middleOf(low) >= middleOf(to) || middleOf(high) <= middleOf(from)) return [[from, to]]
  return [...(middleOf(low) > middleOf(from) ? [[from, low] as const] : []), ...(middleOf(high) < middleOf(to) ? [[high, to] as const] : [])]
})

/** The same height, worked out on both sides of a stop, gives the same number. */
const round = (height: number) => Math.round(height * 1e7) / 1e7 + 0
const rounded = ([low, high]: Span): Span => {
  const [a, b] = [round(low[0]), round(low[1])]
  return [[a, b], [Math.max(a, round(high[0])), Math.max(b, round(high[1]))]]
}

/** The upright sides between what is on the left and on the right of a place. */
function addUpright(sides: Sides, at: number, left: ReadonlyArray<readonly [number, number]>, right: ReadonlyArray<readonly [number, number]>) {
  const heights = [...new Set([...left, ...right].flat())].sort((a, b) => a - b)
  for (let i = 1; i < heights.length; i++) {
    const [low, high] = [heights[i - 1]!, heights[i]!]
    const isIn = (spans: typeof left) => spans.some(([a, b]) => a <= low && b >= high)
    if (isIn(left) && !isIn(right)) sides.add([at, low], [at, high])
    if (isIn(right) && !isIn(left)) sides.add([at, high], [at, low])
  }
}

/** Sides with the area on their left. Two that go there and back bound nothing. */
class Sides {
  private readonly from = new Map<string, { at: Point; to: Point[] }>()

  add(a: Point, b: Point) {
    if (keyOf(a) === keyOf(b)) return
    const back = this.startAt(b).to
    const same = back.findIndex((to) => keyOf(to) === keyOf(a))
    if (same >= 0) back.splice(same, 1)
    else this.startAt(a).to.push(b)
  }

  private startAt(at: Point) {
    const known = this.from.get(keyOf(at))
    if (known) return known
    const start = { at, to: [] }
    this.from.set(keyOf(at), start)
    return start
  }

  /** Every side, in closed rings. Where rings touch, each turns back to its own area. */
  rings(): Point[][] {
    const rings: Point[][] = []
    for (const start of this.from.values()) {
      while (start.to.length > 0) {
        const ring = [start.at]
        for (let [here, next] = [start.at, start.to.pop()!]; keyOf(next) !== keyOf(start.at);) {
          ring.push(next)
          const ways = this.from.get(keyOf(next))!.to
          const back = Math.atan2(here[1] - next[1], here[0] - next[0])
          const turn = ([x, y]: Point) => (back - Math.atan2(y - next[1], x - next[0]) + 4 * Math.PI) % (2 * Math.PI)
          const [way] = ways.toSorted((a, b) => turn(a) - turn(b))
          ways.splice(ways.indexOf(way!), 1)
          ;[here, next] = [next, way!]
        }
        rings.push(ring)
      }
    }
    return rings
  }
}

const keyOf = ([x, y]: Point) => `${x} ${y}`

function polygonsOf(rings: readonly Point[][]): Polygon[] {
  const polygons = rings.filter((ring) => signedArea(ring) > 1e-9).map((outer): Polygon => ({ outer: tidy(outer), holes: [] }))
  for (const hole of rings.filter((ring) => signedArea(ring) < -1e-9)) {
    const middle: Point = [(hole[0]![0] + hole[1]![0]) / 2, (hole[0]![1] + hole[1]![1]) / 2]
    polygons.find(({ outer }) => contains({ outer, holes: [] }, middle))?.holes.push(tidy(hole))
  }
  return polygons
}
