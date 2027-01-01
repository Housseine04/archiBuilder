import { outlineProblem } from '../core/around'
import type { Command, Id, Point, SiteOutline, Surroundings } from '../core/types'
import { changed, middleOfOutline, shifted } from './changes'
import { add, redraw, shift } from './commands'
import { PER_METRE } from './constants'
import type { Extract } from './types'

/**
 * What a hand does to a neighbour or a tree on the plan of the site, in the axes of the extract. Each gesture gives what is shown while it goes on,
 * and the commands of one step to undo, or the reason why it cannot be, in French. Nothing here changes anything.
 */

export interface Site {
  extract: Pick<Extract, 'neighbours' | 'trees' | 'radius'>
  around: Surroundings
}

/** A corner of an outline, or the side that starts there and runs to the next one: the part, the ring in it (0 is the outer one, then its holes) and the corner in the ring. */
export interface Corner {
  part: number
  ring: number
  corner: number
}

/** `now` is the outline or the place as it would be. */
export type Done<T> = { commands: Command[]; now: T } | { refused: string }

const OUTSIDE = 'Hors de la zone relevée : les cartes ne vont pas plus loin.'
const NO_OUTLINE = "Ce voisin n'a pas de contour à redessiner."
const NOT_THERE = "Ce coin ou ce côté n'existe plus."

const cm = (value: number) => Math.round(value * PER_METRE) / PER_METRE + 0
const rounded = ([x, y]: Point): Point => [cm(x), cm(y)]
const twiceArea = (ring: readonly Point[]) => ring.reduce((sum, [x, y], i) => sum + x * ring[(i + 1) % ring.length]![1] - ring[(i + 1) % ring.length]![0] * y, 0)
const isSame = (a: Point, b: Point) => a[0] === b[0] && a[1] === b[1]

/** To the centimetre, without a corner twice in a row, the parts anticlockwise and their holes clockwise. */
function tidy(outline: SiteOutline): SiteOutline {
  const ring = (points: readonly Point[], sign: number) => {
    const corners = points.map(rounded).filter((corner, i, all) => !isSame(corner, all[(i + 1) % all.length]!))
    return twiceArea(corners) * sign < 0 ? corners.reverse() : corners
  }
  return outline.map(({ outer, holes }) => ({ outer: ring(outer, 1), holes: holes.map((hole) => ring(hole, -1)) }))
}

/**
 * The outline of a neighbour as it is shown now, with what the architect already changed. The corners and the sides of a gesture are counted in this one:
 * a map can give an outline that turns the other way.
 */
export const outlineOf = ({ extract, around }: Site, id: Id): SiteOutline | undefined => {
  const found = changed(extract, around).neighbours.find((one) => one.id === id)?.footprint
  return found && found.length > 0 ? tidy(found) : undefined
}

export const ringOf = (outline: SiteOutline, { part, ring }: Corner): Point[] | undefined => (ring === 0 ? outline[part]?.outer : outline[part]?.holes[ring - 1])

const withRing = (outline: SiteOutline, { part, ring }: Corner, points: Point[]): SiteOutline => outline.map((one, i) =>
  (i !== part ? one : ring === 0 ? { ...one, outer: points } : { ...one, holes: one.holes.map((hole, h) => (h === ring - 1 ? points : hole)) }))

const isInside = ({ extract }: Site, at: Point) => Math.hypot(...at) <= extract.radius

/** Another outline for a neighbour. `placed` are the corners that the gesture put somewhere. */
function redrawn(site: Site, id: Id, outline: SiteOutline, placed: readonly Point[]): Done<SiteOutline> {
  if (!placed.every((at) => isInside(site, at))) return { refused: OUTSIDE }
  const now = tidy(outline)
  const problem = outlineProblem(now)
  return problem ? { refused: `Contour : ${problem}.` } : { commands: redraw(site.around, id, now), now }
}

/** One ring of a neighbour made again from its corners. */
function reshaped(site: Site, id: Id, at: Corner, remake: (ring: Point[], corner: number) => { ring: Point[]; placed: Point[] } | string): Done<SiteOutline> {
  const outline = outlineOf(site, id)
  if (!outline) return { refused: NO_OUTLINE }
  const ring = ringOf(outline, at)
  if (!ring || !Number.isInteger(at.corner) || at.corner < 0 || at.corner >= ring.length) return { refused: NOT_THERE }
  const made = remake(ring, at.corner)
  return typeof made === 'string' ? { refused: made } : redrawn(site, id, withRing(outline, at, made.ring), made.placed)
}

/** A corner goes where the hand is. */
export const dragCorner = (site: Site, id: Id, at: Corner, to: Point): Done<SiteOutline> =>
  reshaped(site, id, at, (ring, corner) => ({ ring: ring.with(corner, to), placed: [to] }))

/** A new corner after the one where the side starts, where the hand is: on the side, or pulled away from it. */
export const addCorner = (site: Site, id: Id, side: Corner, to: Point): Done<SiteOutline> =>
  reshaped(site, id, side, (ring, corner) => ({ ring: ring.toSpliced(corner + 1, 0, to), placed: [to] }))

export const removeCorner = (site: Site, id: Id, at: Corner): Done<SiteOutline> =>
  reshaped(site, id, at, (ring, corner) => ({ ring: ring.toSpliced(corner, 1), placed: [] }))

/** The place on a side that is nearest to the hand, for a corner added with one touch. */
export function onSide(outline: SiteOutline, side: Corner, [x, y]: Point): Point | undefined {
  const ring = ringOf(outline, side)
  const [a, b] = [ring?.[side.corner], ring?.[(side.corner + 1) % (ring?.length ?? 1)]]
  if (!a || !b) return undefined
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
  const along = Math.min(Math.max(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1), 0), 1)
  return [a[0] + dx * along, a[1] + dy * along]
}

/** Where two lines meet, each given by a place and a direction. Undefined when they run the same way. */
function meeting([ax, ay]: Point, [ux, uy]: Point, [bx, by]: Point, [vx, vy]: Point): Point | undefined {
  const size = ux * vy - uy * vx
  if (Math.abs(size) < 1e-6 * Math.hypot(ux, uy) * Math.hypot(vx, vy)) return undefined
  const along = ((bx - ax) * vy - (by - ay) * vx) / size
  return [ax + ux * along, ay + uy * along]
}

/** A side moved parallel to itself until it passes through a place. The sides before and after it keep their direction and only change length. */
function slid(ring: Point[], side: number, through: Point): { ring: Point[]; placed: Point[] } {
  const at = (i: number) => ring[((i % ring.length) + ring.length) % ring.length]!
  const [before, from, to, after] = [at(side - 1), at(side), at(side + 1), at(side + 2)]
  const along: Point = [to[0] - from[0], to[1] - from[1]]
  const long = Math.hypot(...along) || 1
  const away = ((through[0] - from[0]) * -along[1] + (through[1] - from[1]) * along[0]) / long
  const aside = ([x, y]: Point): Point => [x - (along[1] / long) * away, y + (along[0] / long) * away]
  const placed = [
    meeting(before, [from[0] - before[0], from[1] - before[1]], through, along) ?? aside(from),
    meeting(after, [to[0] - after[0], to[1] - after[1]], through, along) ?? aside(to),
  ] as [Point, Point]
  return { ring: ring.with(side, placed[0]).with((side + 1) % ring.length, placed[1]), placed }
}

/** A side follows the hand, parallel to itself. */
export const dragSide = (site: Site, id: Id, side: Corner, to: Point): Done<SiteOutline> =>
  reshaped(site, id, side, (ring, corner) => slid(ring, corner, to))

/**
 * A side gets a typed length. The end named by `keeps` stays where it is. At the other end, the next side moves parallel to itself,
 * so that a right angle stays one.
 */
export const sideLength = (site: Site, id: Id, side: Corner, length: number, keeps: 'start' | 'end' = 'start'): Done<SiteOutline> =>
  reshaped(site, id, side, (ring, corner) => {
    if (!(length > 0)) return 'Longueur : il faut une valeur supérieure à zéro.'
    const [from, to] = [ring[corner]!, ring[(corner + 1) % ring.length]!]
    const long = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1
    const [stays, goes, next] = keeps === 'start' ? [from, to, corner + 1] : [to, from, corner - 1]
    return slid(ring, (next + ring.length) % ring.length, [stays[0] + ((goes[0] - stays[0]) / long) * length, stays[1] + ((goes[1] - stays[1]) / long) * length])
  })

/** How long a side is now, in metres. */
export function lengthOf(outline: SiteOutline, side: Corner): number | undefined {
  const ring = ringOf(outline, side)
  const [a, b] = [ring?.[side.corner], ring?.[(side.corner + 1) % (ring?.length ?? 1)]]
  return a && b ? Math.hypot(b[0] - a[0], b[1] - a[1]) : undefined
}

/** A whole neighbour somewhere else. One of the maps keeps the outline of the map, and its real faces. */
export function moveNeighbour(site: Site, id: Id, by: Point): Done<SiteOutline> {
  const outline = outlineOf(site, id)
  if (!outline) return { refused: NO_OUTLINE }
  const now = shifted(outline, rounded(by))
  return isInside(site, middleOfOutline(now)) ? { commands: shift(site.around, id, rounded(by)), now } : { refused: OUTSIDE }
}

export function moveTree(site: Site, id: Id, by: Point): Done<Point> {
  const tree = changed(site.extract, site.around).trees.find((one) => one.id === id)
  if (!tree) return { refused: "Cet arbre n'existe plus." }
  const now: Point = [tree.at[0] + cm(by[0]), tree.at[1] + cm(by[1])]
  return isInside(site, now) ? { commands: shift(site.around, id, rounded(by)), now } : { refused: OUTSIDE }
}

/**
 * A building that the maps do not have, or that is planned, from the corners that the architect put down. `id` comes from `ownId`.
 * Without a height, it waits for one as those of the maps do.
 */
export function drawBuilding(site: Site, id: Id, corners: readonly Point[], height: number | null): Done<SiteOutline> {
  if (!corners.every((at) => isInside(site, at))) return { refused: OUTSIDE }
  const now = tidy([{ outer: [...corners], holes: [] }])
  const problem = outlineProblem(now)
  return problem ? { refused: `Contour : ${problem}.` } : { commands: add(id, { outline: now, ...(height !== null && { height }) }), now }
}

/** A tree that the maps do not have. `id` comes from `ownId`. */
export function plantTree(site: Site, id: Id, at: Point, height: number | null): Done<Point> {
  const now = rounded(at)
  return isInside(site, now) ? { commands: add(id, { at: now, ...(height !== null && { height }) }), now } : { refused: OUTSIDE }
}
