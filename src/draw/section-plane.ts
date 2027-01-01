import type { Id, Point, Project, SectionLine } from '../core/types'
import type { Polygon } from '../plan'
import { standingWalls } from '../shapes/storeys'
import { across, type View } from './faces'
import { line } from './paper'
import { topAlong } from './places'
import { partsOf } from './region'
import type { Mark } from './types'
import type { Place } from './unknown'

/** Further than any building, in metres. */
const FAR = 1000

type Span = readonly [from: number, to: number]

/** The plane of a section looks to the left of its line. */
export function viewOf({ from, to }: SectionLine): View {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1])
  const right: Point = [(to[0] - from[0]) / length, (to[1] - from[1]) / length]
  const ahead: Point = [-right[1], right[0]]
  return { right, ahead, start: -(from[0] * ahead[0] + from[1] * ahead[1]) }
}

/** Where the plane goes through a shape of the plan: places across the drawing, in metres. */
export function crossed({ from: [x, y] }: SectionLine, view: View, polygon: Polygon): Span[] {
  const [dx, dy] = view.right
  const plane: Point[] = [[x - dx * FAR, y - dy * FAR], [x + dx * FAR, y + dy * FAR]]
  return partsOf(plane, [polygon], 'inside').map((part) => [across(view)(part[0]!), across(view)(part.at(-1)!)])
}

const rectangle = ([from, to]: Span, low: number, high: number): Polygon => ({ outer: [[from, low], [to, low], [to, high], [from, high]], holes: [] })

/** The air gaps of the walls that are cut. Nothing is seen through them: they are closed further along the wall. */
export function cavities(project: Project, section: SectionLine, view: View): Polygon[] {
  return Object.keys(project.storeys).flatMap((storey) => standingWalls(project, storey)).flatMap(({ layers, openings, base, low, high }) => {
    const gaps = layers.filter(({ layer }) => layer.role === 'cavity').flatMap(({ polygon }) => crossed(section, view, polygon))
    if (gaps.length === 0) return []
    const holes = openings.filter(({ polygon }) => crossed(section, view, polygon).length > 0).sort((a, b) => a.sill - b.sill)
    const [starts, ends] = [[low, ...holes.map(({ head }) => base + head)], [...holes.map(({ sill }) => base + sill), high]]
    return gaps.flatMap((gap) => starts.flatMap((start, i) => {
      const [from, to] = [Math.max(low, start), Math.min(high, ends[i]!)]
      return to > from ? [rectangle(gap, from, to)] : []
    }))
  })
}

/** The outline of openings that cannot be cut yet, where the plane goes through them. */
export function cutPlaces(places: ReadonlyMap<Id, Place>, section: SectionLine, view: View, mm: number): Mark[] {
  const [x, y] = section.from
  const at = (place: number): Point => [x + view.right[0] * (place - across(view)([x, y])), y + view.right[1] * (place - across(view)([x, y]))]
  return [...places.values()].flatMap((place) => crossed(section, view, place.polygon).map(([from, to]) => {
    const top = topAlong(place, at(to), at(from)).map((one): Point => [across(view)(one.at), one.height])
    return line('incomplete', [[from, place.low] as Point, [to, place.low] as Point, ...top].map(([u, v]) => [u * mm, v * mm] as const), true)
  }))
}
