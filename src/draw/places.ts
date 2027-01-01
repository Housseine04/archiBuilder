import type { Id, Point } from '../core/types'
import type { Polygon } from '../plan'
import { heightsAlong } from '../roofs'
import type { Shape } from '../shapes/types'
import { across, type View } from './faces'
import type { Sight } from './sight'
import type { LeftOut, Place } from './unknown'

/** Smaller turns belong to a curved wall, and are no corner of the opening. */
const CORNER = Math.sin((22 * Math.PI) / 180)
/** Parts of a line this close to each other are one, in metres. */
const TOUCHING = 0.001

type Seen = Pick<Sight, 'visible'>

/** Where the parts without volume stand, as far as their place is known and nothing hides it. In metres. */
export function waitingLines(shapes: ReadonlyMap<Id, Shape>, missing: readonly LeftOut[], places: ReadonlyMap<Id, Place>, view: View, sight: Seen): [Point, Point][] {
  return missing.flatMap(({ id }) => {
    const [place, outline] = [places.get(id), shapes.get(id)?.outline]
    if (place) return visibleParts(place, view, sight)
    return outline && outline.z !== null ? traceLines(outline.polygon, outline.z, view, sight) : []
  })
}

/** The outline of an opening that cannot be cut yet, dashed on the faces of the wall that are seen. */
export function visibleParts(place: Place, view: View, { visible }: Seen): [Point, Point][] {
  const { polygon: { outer }, low } = place
  const edges = outer.flatMap((from, i) => {
    const [before, to] = [outer.at(i - 1)!, outer[(i + 1) % outer.length]!]
    const top = topAlong(place, from, to)
    return [
      [on(view, from, low), on(view, to, low)] as const,
      ...top.slice(1).map((next, k) => [on(view, top[k]!.at, top[k]!.height), on(view, next.at, next.height)] as const),
      ...(turnAt(before, from, to) > CORNER ? [[on(view, from, low), on(view, from, top[0]!.height)] as const] : []),
    ]
  })
  return edges.flatMap(([a, b]) => visible(a, b))
}

/** The top of a place from one of its corners to the next: its own height, or the underside of the roof where that is lower. */
export function topAlong({ low, high, roofs }: Pick<Place, 'low' | 'high' | 'roofs'>, from: Point, to: Point): { at: Point; height: number }[] {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1])
  const stretches = roofs.flatMap((roof) => heightsAlong(roof, from, to))
  const crossed = stretches.flatMap((one) => ((one.low - high) * (one.high - high) < 0 ? [one.from + ((one.to - one.from) * (high - one.low)) / (one.high - one.low)] : []))
  const stops = [0, ...stretches.flatMap((one) => [one.from, one.to]), ...crossed, length].sort((a, b) => a - b).filter((stop, i, all) => i === 0 || stop - all[i - 1]! > TOUCHING)
  return stops.map((stop) => {
    const over = stretches.filter((one) => stop > one.from - TOUCHING && stop < one.to + TOUCHING)
      .map((one) => one.low + ((one.high - one.low) * (stop - one.from)) / (one.to - one.from))
    const t = stop / length
    return { at: [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t], height: Math.max(low, Math.min(high, ...over)) }
  })
}

/** Another part without volume: a line at its height, across what is seen of it. */
function traceLines(outline: Polygon, height: number, view: View, { visible }: Seen): [Point, Point][] {
  const parts = outline.outer.flatMap((from, i) => visible(on(view, from, height), on(view, outline.outer[(i + 1) % outline.outer.length]!, height)))
    .map(([[a], [b]]): [number, number] => [Math.min(a, b), Math.max(a, b)]).sort((p, q) => p[0] - q[0])
  const joined: [number, number][] = []
  for (const [from, to] of parts) {
    const last = joined.at(-1)
    if (last && from <= last[1] + TOUCHING) last[1] = Math.max(last[1], to)
    else if (to > from + TOUCHING) joined.push([from, to])
  }
  return joined.map(([from, to]) => [[from, height], [to, height]])
}

/** A place in the picture: across, height and distance from the viewer. */
const on = (view: View, at: Point, height: number) => [across(view)(at), height, at[0] * view.ahead[0] + at[1] * view.ahead[1] + view.start] as const

function turnAt([ax, ay]: Point, [x, y]: Point, [bx, by]: Point): number {
  return Math.abs((x - ax) * (by - y) - (y - ay) * (bx - x)) / (Math.hypot(x - ax, y - ay) * Math.hypot(bx - x, by - y))
}
