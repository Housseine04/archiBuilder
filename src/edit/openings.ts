import { elementName, metres, nounOf } from '../core/french'
import { lengthOf, segmentsOf } from '../core/geometry'
import { sizesOf } from '../core/opening'
import type { Element, Id, Opening, Param, Path, Point, Project, Wall } from '../core/types'
import { clean, resolve } from '../core/values'
import { given } from './change'
import { FINEST, HOLD, JOINED } from './limits'
import { dot, gap, minus, nearest, rounded, towards } from './plane'
import { isNear, placeAlong, placeOf, type Scene, type WallPlace } from './scene'
import { cornersSeen } from './seen'
import { stepOf } from './snap'
import type { Touch } from './types'

/** Sums of decimal metres are not exact. */
const NEAR = 1e-4

interface Span {
  id: Id
  from: number
  to: number
}

/** The openings of a wall whose place is known, in order. */
export function spansOn({ project, openings }: Scene, wall: Id, without?: Id): Span[] {
  return (openings.get(wall) ?? []).flatMap((opening): Span[] => {
    const [from, width] = [resolve(project, opening.position), resolve(project, opening.width)]
    return from === undefined || opening.id === without ? [] : [{ id: opening.id, from, to: from + (width ?? 0) }]
  }).sort((a, b) => a.from - b.from)
}

/** The free part of a wall around a place: up to its corners or to the openings beside it. */
export function freeAround(scene: Scene, place: WallPlace, from: number, to: number, without?: Id): { from: number; to: number; before: Id | null; after: Id | null } {
  const middle = (from + to) / 2
  const spans = spansOn(scene, place.wall.id, without)
  const before = spans.findLast((span) => (span.from + span.to) / 2 <= middle)
  const after = spans.find((span) => (span.from + span.to) / 2 > middle)
  const corners = cornersSeen(scene, place)
  return { from: before?.to ?? corners.from, to: after?.from ?? corners.to, before: before?.id ?? null, after: after?.id ?? null }
}

/** Why an opening cannot stand at a place, or null. One may stand above another one. */
export function openingProblem(scene: Scene, { wall, length }: WallPlace, opening: Opening): string | null {
  const { project } = scene
  const name = `${nounOf(opening).feminine ? 'Cette' : 'Ce'} ${nounOf(opening).one}`
  const [from, width] = [resolve(project, opening.position), resolve(project, opening.width) ?? 0]
  if (from === undefined) return null
  if (width > length + NEAR) return `${name} (${metres(width)}) est plus large que son mur (${metres(length)}).`
  if (from < -NEAR) return `${name} commence avant le début du mur.`
  if (from + width > length + NEAR) return `${name} dépasse la fin du mur.`
  const { sill, height } = sizesOf(project, opening)
  const other = spansOn(scene, wall.id, opening.id).find((span) => {
    const isBeside = from >= span.to - NEAR || from + width <= span.from + NEAR
    if (isBeside && Math.abs(from - span.from) > NEAR) return false
    const { sill: low, height: high } = sizesOf(project, project.elements[span.id] as Opening)
    const isAbove = low !== undefined && sill !== undefined && ((height !== undefined && low >= sill + height - NEAR) || (high !== undefined && sill >= low + high - NEAR))
    return !isAbove
  })
  if (!other) return null
  return `Il y a déjà ${withArticle(project, project.elements[other.id]!)} à cet endroit du mur.`
}

const withArticle = (project: Project, element: Element) => {
  const name = elementName(project, element)
  const { one, feminine } = nounOf(element)
  return element.name ? name : `${feminine ? 'une' : 'un'} ${one}`
}

/**
 * The openings of a wall whose path changes. Each one keeps its distance to the corner of its side that stays in place,
 * and stays where it is when both corners go aside along their own line.
 */
export function keptOpenings(scene: Scene, wall: Wall): Opening[] {
  const before = scene.walls.get(wall.id)
  const openings = scene.openings.get(wall.id) ?? []
  if (!before || openings.length === 0) return []
  const [old, now] = [stretchesOf(before.wall), stretchesOf(wall)]
  return openings.flatMap((opening) => {
    const from = resolve(scene.project, opening.position)
    if (from === undefined) return []
    const middle = from + (resolve(scene.project, opening.width) ?? 0) / 2
    const i = Math.max(0, old.findLastIndex(({ start }) => start <= middle + NEAR))
    const [was, is] = [old[i], now[i]]
    // A side that the hand has brought to nothing.
    if (!was || !is) return []
    const [ahead, behind] = [minus(is.from, was.from), minus(is.to, was.to)]
    const isWhole = gap(ahead, behind) <= NEAR
    const by = isWhole || Math.hypot(...ahead) <= NEAR ? is.start - was.start
      : Math.hypot(...behind) <= NEAR ? is.start + is.length - was.start - was.length
        : is.start - was.start - dot(ahead, towards(is.from, is.to))
    return Math.abs(by) <= NEAR ? [] : [{ ...opening, position: given(from + by) }]
  })
}

/** Every side of a wall, with its distance along the path. A side that the hand brings down to nothing is still one of them. */
function stretchesOf({ path }: Wall) {
  let start = 0
  return segmentsOf(path, false).map(({ from, to, bulge }) => {
    const length = lengthOf({ points: [from, to], bulges: { 0: bulge } })
    const stretch = { from, to, length, start }
    start += length
    return stretch
  })
}

/** Where the start of an opening comes when the hand brings its middle to a distance along a wall. */
export function settled(scene: Scene, place: WallPlace, opening: Opening, middle: number, { reach, isFree }: Touch): { from: number; isMiddle: boolean } {
  const width = resolve(scene.project, opening.width) ?? 0
  const raw = middle - width / 2
  if (isFree) return { from: rounded(raw, FINEST), isMiddle: false }
  const free = freeAround(scene, place, middle, middle, opening.id)
  const room = free.to - free.from - width
  if (room > NEAR && Math.abs(raw - free.from - room / 2) <= reach * HOLD.middle) return { from: clean(free.from + room / 2), isMiddle: true }
  const [before, after] = [raw - free.from, free.to - raw - width]
  // Close to a corner or to another opening, it stops there.
  if (room >= -NEAR && before < 0 && before >= -reach) return { from: clean(free.from), isMiddle: false }
  if (room >= -NEAR && after < 0 && after >= -reach) return { from: clean(free.to - width), isMiddle: false }
  const step = stepOf(reach)
  return { from: clean(before <= after ? free.from + rounded(before, step) : free.to - width - rounded(after, step)), isMiddle: false }
}

/** The wall under the hand, in its thickness or within reach of its line. */
export function wallUnder(scene: Scene, { at, reach }: Touch): WallPlace | undefined {
  return nearest(scene.walls.values(), Number.MAX_VALUE, (place) => {
    if (!place.edges.some(({ box }) => isNear(box, at, reach + Math.max(place.left, -place.right)))) return Infinity
    const { gap: distance, aside } = placeAlong(place, at)
    const isInside = Math.abs(Math.abs(aside) - distance) < NEAR && aside <= place.left && aside >= place.right
    return isInside || distance <= reach ? distance : Infinity
  })
}

/** What is on one side of a line, once the line is travelled the other way. */
const OTHER_WAY = { left: 'right', centre: 'centre', right: 'left' } as const

/** The same wall travelled the other way, without its openings: only the order of its layers turns. */
export function turnedWall(wall: Wall): Wall {
  const { path, line, cap, upper } = wall
  return {
    ...wall, path: reversedPath(path), line: OTHER_WAY[line],
    ...(cap && { cap: withSides(cap, { left: cap.right, right: cap.left }) }),
    ...(upper && { upper: { ...upper, flush: OTHER_WAY[upper.flush] } }),
  }
}

/** The same wall travelled the other way. It stays where it is, and so do its openings. */
export function reversed(project: Project, wall: Wall, openings: readonly Opening[]): [Wall, ...Opening[]] {
  const { length } = placeOf(project, wall)
  return [turnedWall(wall), ...openings.map((opening): Opening => {
    const [from, width] = [resolve(project, opening.position), resolve(project, opening.width)]
    const { leaf, jambs, mullions, ledge } = opening
    return {
      ...opening,
      ...(from !== undefined && { position: given(length - from - (width ?? 0)) }),
      ...(leaf && { leaf: { ...leaf, hinge: leaf.hinge === 'start' ? 'end' : 'start', side: OTHER_WAY[leaf.side] } }),
      ...(jambs && { jambs: withSides(jambs, { start: jambs.end, end: jambs.start }) }),
      ...(mullions && width !== undefined && { mullions: mullions.map((at) => fromEnd(project, at, width)).toReversed() }),
      ...(ledge && { ledge: { ...ledge, side: OTHER_WAY[ledge.side] } }),
    }
  })]
}

/** The same with its two sides changed, without those that are not given. */
function withSides<T extends object>(whole: T, sides: Partial<T>): T {
  const kept = { ...whole, ...sides }
  for (const side of Object.keys(sides) as (keyof T)[]) if (kept[side] === undefined) delete kept[side]
  return kept
}

/** A distance from the first jamb, counted from the other one. It stays unknown when it is. */
function fromEnd(project: Project, at: Param, width: number): Param {
  const distance = resolve(project, at)
  return distance === undefined ? at : given(width - distance)
}

export function reversedPath({ points, bulges }: Path): Path {
  const last = points.length - 2
  return {
    points: points.toReversed(),
    ...(bulges && { bulges: Object.fromEntries(Object.entries(bulges).map(([i, bulge]) => [last - Number(i), -bulge])) }),
  }
}

/** Whether a point is one of the ends of a wall. */
export const endAt = ({ path: { points } }: Wall, at: Point): 'start' | 'end' | null =>
  gap(points[0]!, at) <= JOINED ? 'start' : gap(points.at(-1)!, at) <= JOINED ? 'end' : null
