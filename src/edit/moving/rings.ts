import type { Element, Item, Path, Point, Room, SectionLine } from '../../core/types'
import { JOINED } from '../limits'
import { cleaned, cross, dot, meet, minus, plus, towards, turned, wholeTurn } from '../plane'

/** What is made of points, without the walls, whose corners depend on each other, and the openings, which only have a place on a wall. */
export type Shaped = Exclude<Element, { type: 'wall' | 'opening' | 'room' | 'item' }>

export const isShaped = (element: Element): element is Shaped => 'outline' in element || element.type === 'stair' || element.type === 'railing' || element.type === 'limit'

/** The lines of an element, its outline first and then its holes. */
export function ringsOf(element: Shaped): Path[] {
  if ('path' in element) return [element.path]
  return 'holes' in element ? [element.outline, ...(element.holes ?? [])] : [element.outline]
}

export function withRing<T extends Shaped>(element: T, ring: number, path: Path): T {
  if ('path' in element) return { ...element, path }
  if (ring === 0) return { ...element, outline: path }
  return 'holes' in element ? { ...element, holes: element.holes?.map((hole, i) => (i === ring - 1 ? path : hole)) } : element
}

export const isClosed = (element: Shaped): boolean => 'outline' in element

const mapped = (path: Path, map: (at: Point) => Point): Path => ({ ...path, points: path.points.map((at) => cleaned(map(at))) })

/** An element with all its points somewhere else. Openings follow their wall. */
function remade<T extends Element>(element: T, map: (at: Point) => Point): T {
  if (element.type === 'opening') return element
  if ('at' in element) return { ...element, at: cleaned(map((element as Room | Item).at)) }
  if ('path' in element) return { ...element, path: mapped(element.path, map) }
  return { ...element, outline: mapped(element.outline, map), ...('holes' in element && { holes: element.holes?.map((hole) => mapped(hole, map)) }) }
}

export const shifted = <T extends Element>(element: T, by: Point): T => remade(element, (at) => plus(at, by))

export function rotated<T extends Element>(element: T, centre: Point, degrees: number): T {
  const next = remade(element, (at) => turned(at, centre, degrees))
  return next.type === 'item' ? { ...next, rotation: wholeTurn(next.rotation + degrees) } : next
}

export const shiftedLine = (line: SectionLine, by: Point): SectionLine => ({ ...line, from: cleaned(plus(line.from, by)), to: cleaned(plus(line.to, by)) })

/** A path whose point goes to another place. */
export const withPoint = (path: Path, index: number, to: Point): Path => ({ ...path, points: path.points.map((at, i) => (i === index ? cleaned(to) : at)) })

/** A closed path whose side goes aside, parallel to itself. Its two ends slide along the sides beside it. */
export function withSide(path: Path, index: number, by: Point): Path {
  const { points } = path
  const at = (i: number) => points[(i + points.length) % points.length]!
  const [from, to] = [at(index), at(index + 1)]
  const direction = towards(from, to)
  const slid = (corner: Point, next: Point) => meet(plus(from, by), direction, corner, towards(corner, next)) ?? plus(corner, by)
  const places = new Map([[index % points.length, slid(from, at(index - 1))], [(index + 1) % points.length, slid(to, at(index + 2))]])
  return { ...path, points: points.map((point, i) => cleaned(places.get(i) ?? point)) }
}

/** The directions of the two sides of a rectangle, or null for any other outline. */
export function rectangleOf({ points, bulges }: Path): [Point, Point] | null {
  if (points.length !== 4 || (bulges && Object.values(bulges).some((bulge) => bulge !== 0))) return null
  const [a, b, c, d] = points as [Point, Point, Point, Point]
  const isSquare = Math.abs(dot(towards(a, b), towards(b, c))) < 1e-3
  const isClosing = Math.hypot(...minus(plus(a, minus(c, b)), d)) <= JOINED
  return isSquare && isClosing && Math.abs(cross(minus(b, a), minus(c, b))) > 0 ? [towards(a, b), towards(b, c)] : null
}
