import type { Id, Point } from '../core/types'
import type { Polygon } from '../plan'
import type { Shape } from '../shapes/types'
import { across, type View } from './faces'
import { line } from './paper'
import type { Sight } from './sight'
import type { Mark, Spot } from './types'
import type { LeftOut, Place } from './unknown'

/** Smaller turns belong to a curved wall, and are no corner of the opening. */
const CORNER = Math.sin((22 * Math.PI) / 180)
/** Parts of a line this close to each other are one, in metres. */
const TOUCHING = 0.001

type Seen = Pick<Sight, 'visible'>

/** Where the parts without volume stand, as far as their place is known and nothing hides it. */
export function waitingMarks(shapes: ReadonlyMap<Id, Shape>, missing: readonly LeftOut[], places: ReadonlyMap<Id, Place>, view: View, sight: Seen, mm: number): Mark[] {
  return missing.flatMap(({ id }) => {
    const [place, outline] = [places.get(id), shapes.get(id)?.outline]
    if (place) return placeMarks(place, view, sight, mm)
    return outline && outline.z !== null ? traceMarks(outline.polygon, outline.z, view, sight, mm) : []
  })
}

/** The outline of an opening that cannot be cut yet, dashed on the faces of the wall that are seen. */
function placeMarks({ polygon: { outer }, low, high }: Place, view: View, { visible }: Seen, mm: number): Mark[] {
  const edges = outer.flatMap((from, i) => {
    const [before, to] = [outer.at(i - 1)!, outer[(i + 1) % outer.length]!]
    return [
      ...[low, high].map((height) => [on(view, from, height), on(view, to, height)] as const),
      ...(turnAt(before, from, to) > CORNER ? [[on(view, from, low), on(view, from, high)] as const] : []),
    ]
  })
  return edges.flatMap(([a, b]) => visible(a, b)).map((ends) => line('incomplete', ends.map(([u, v]): Spot => [u * mm, v * mm])))
}

/** Another part without volume: a line at its height, across what is seen of it. */
function traceMarks(outline: Polygon, height: number, view: View, { visible }: Seen, mm: number): Mark[] {
  const parts = outline.outer.flatMap((from, i) => visible(on(view, from, height), on(view, outline.outer[(i + 1) % outline.outer.length]!, height)))
    .map(([[a], [b]]): [number, number] => [Math.min(a, b), Math.max(a, b)]).sort((p, q) => p[0] - q[0])
  const joined: [number, number][] = []
  for (const [from, to] of parts) {
    const last = joined.at(-1)
    if (last && from <= last[1] + TOUCHING) last[1] = Math.max(last[1], to)
    else if (to > from + TOUCHING) joined.push([from, to])
  }
  return joined.map(([from, to]) => line('incomplete', [[from * mm, height * mm], [to * mm, height * mm]]))
}

/** A place in the picture: across, height and distance from the viewer. */
const on = (view: View, at: Point, height: number) => [across(view)(at), height, at[0] * view.ahead[0] + at[1] * view.ahead[1] + view.start] as const

function turnAt([ax, ay]: Point, [x, y]: Point, [bx, by]: Point): number {
  return Math.abs((x - ax) * (by - y) - (y - ay) * (bx - x)) / (Math.hypot(x - ax, y - ay) * Math.hypot(bx - x, by - y))
}
