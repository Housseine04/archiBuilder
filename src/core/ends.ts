import { joinsOf } from './joins'
import { sizesOf } from './opening'
import { pointAt } from './path'
import { pushed, sidesAcross } from './sides'
import { depthOf, faceEnd, offsetsOf } from './solids'
import { isUpright } from './tie'
import type { Bound, Element, Id, Path, Point, Project, Wall } from './types'
import { clean, find, heightOf, known, resolve } from './values'
import { cross, dot, gap, minus, ofAngle, plus, times } from './vectors'
import { sidesOfWall } from './walls-aside'

/** Places this close to a line are on it. */
const ASIDE = 0.01

/** The direction in which a length is measured: a direction of length 1 in plan, or upright. */
export type Axis = Point | 'up'

/** What a length can start from, besides a level. */
export const holderOf = (bound: Exclude<Bound, { kind: 'level' }>): Id =>
  bound.kind === 'wall' ? bound.wall : bound.kind === 'opening' ? bound.opening : bound.element

/** The wall of which a length takes a whole face, and not one end. */
const wholeFace = (project: Project, bound: Bound): Wall | undefined => {
  if (bound.kind !== 'wall' || bound.end) return undefined
  const wall = find(project.elements, bound.wall)
  return wall?.type === 'wall' ? wall : undefined
}

/**
 * The direction of figures that follow each other through these places. Undefined when they are not on one line, or while a value
 * is missing.
 */
export function axisOf(project: Project, bounds: readonly Bound[], along?: number): Axis | undefined {
  const upright = bounds.filter(isUpright).length
  if (upright > 0) return upright === bounds.length ? 'up' : undefined
  if (along !== undefined) return ofAngle(along)
  // Square to a face. Of a wall with several sides, the one that suits the other places.
  const sides = bounds.flatMap((bound) => {
    const wall = wholeFace(project, bound)
    return wall ? sidesOfWall(wall).filter(({ isCurved }) => !isCurved).sort((a, b) => b.length - a.length) : []
  })
  if (bounds.some((bound) => wholeFace(project, bound))) {
    return sides.map(({ direction: [x, y] }): Point => [-y, x]).find((axis) => bounds.every((bound) => placeOn(project, bound, axis) !== undefined))
  }
  const places = bounds.map((bound) => pointOf(project, bound))
  const [from, to] = [places[0], places.at(-1)]
  if (!from || !to || gap(from, to) === 0) return undefined
  const axis = times(minus(to, from), 1 / gap(from, to))
  // Lengths that turn a corner have no direction in common.
  return places.every((place) => !place || Math.abs(cross(axis, minus(place, from))) < ASIDE) ? axis : undefined
}

/** How far along a direction a place is. Undefined while a value is missing, or for a face that does not lie across it. */
export function placeOn(project: Project, bound: Bound, axis: Axis): number | undefined {
  if (isUpright(bound) !== (axis === 'up')) return undefined
  const place = axis === 'up' ? heightAt(project, bound) : spotAlong(project, bound, axis)
  return place === undefined ? undefined : clean(place)
}

function spotAlong(project: Project, bound: Bound, axis: Point): number | undefined {
  const wall = wholeFace(project, bound)
  const at = wall && bound.kind === 'wall' ? faceAcross(project, wall, bound.face, axis) : pointOf(project, bound)
  return at && dot(at, axis)
}

/** A point of the longest side of a wall that lies across a direction, on one of its faces. */
function faceAcross(project: Project, wall: Wall, face: 'left' | 'right' | 'path', axis: Point): Point | undefined {
  const [side] = sidesAcross(sidesOfWall(wall), axis)
  if (!side) return undefined
  const offset = offsetOf(project, wall, face)
  const [x, y] = side.direction
  return offset === undefined ? undefined : plus(side.from, times([-y, x], offset))
}

/** How far a face is to the left of the path. Undefined while the thickness of the wall is not known. */
function offsetOf(project: Project, wall: Wall, face: 'left' | 'right' | 'path'): number | undefined {
  if (face === 'path') return 0
  if (wall.line !== face && depthOf(project, wall) === undefined) return undefined
  return offsetsOf(project, wall)[face === 'left' ? 0 : 1]
}

/** The corners of the face of a wall, from one end to the other, or the one place of anything else. None for a curve, or while a value is missing. */
export function cornersOf(project: Project, bound: Bound): Point[] | undefined {
  const wall = wholeFace(project, bound)
  if (!wall || bound.kind !== 'wall') {
    const at = pointOf(project, bound)
    return at && [at]
  }
  const [sides, offset] = [sidesOfWall(wall), offsetOf(project, wall, bound.face)]
  const ends = (['start', 'end'] as const).map((end) => wallEnd(project, wall, bound.face, end))
  if (offset === undefined || !ends[0] || !ends[1] || sides.some(({ isCurved }) => isCurved)) return undefined
  const { points } = pushed(wall.path, false, new Map(sides.map(({ index, direction: [x, y] }) => [index, times([-y, x], offset)])))
  return [ends[0], ...points.slice(1, -1), ends[1]]
}

function pointOf(project: Project, bound: Bound): Point | undefined {
  if (bound.kind === 'level') return undefined
  const element = find(project.elements, holderOf(bound))
  if (!element) return undefined
  switch (bound.kind) {
    case 'wall': return element.type === 'wall' && bound.end ? wallEnd(project, element, bound.face, bound.end) : undefined
    case 'point': return pathsOf(element).flatMap(({ points }) => points)[bound.point]
    case 'opening': {
      const wall = element.type === 'opening' ? find(project.elements, element.wall) : undefined
      if (element.type !== 'opening' || wall?.type !== 'wall') return undefined
      const [position, width] = [resolve(project, element.position), bound.edge === 'end' ? resolve(project, element.width) : 0]
      return position === undefined || width === undefined ? undefined : pointAt(wall.path, position + width).at
    }
    default: return undefined
  }
}

function wallEnd(project: Project, wall: Wall, face: 'left' | 'right' | 'path', side: 'start' | 'end'): Point | undefined {
  if (face === 'path') return wall.path.points.at(side === 'start' ? 0 : -1)
  if (offsetOf(project, wall, face) === undefined) return undefined
  const walls = Object.values(project.elements).filter((element) => element.type === 'wall' && element.storey === wall.storey) as Wall[]
  const end = joinsOf(project, walls).get(wall)?.ends.find((one) => one.side === side)
  return end && faceEnd(project, end, face, walls)
}

/** The lines of an element, its outline first and then its holes. */
export function pathsOf(element: Element): Path[] {
  if ('path' in element) return [element.path]
  return 'outline' in element ? [element.outline, ...('holes' in element ? element.holes ?? [] : [])] : []
}

function heightAt(project: Project, bound: Bound): number | undefined {
  if (bound.kind === 'level') return known(find(project.levels, bound.level)?.elevation)
  const element = find(project.elements, holderOf(bound))
  if (!element || bound.kind === 'wall' || bound.kind === 'point') return undefined
  const isLow = bound.kind === 'opening' ? bound.edge === 'sill' : bound.kind === 'bottom'
  const sum = (a: number | undefined, b: number | undefined) => (a === undefined || b === undefined ? undefined : a + b)
  switch (element.type) {
    case 'wall': case 'pillar': case 'lift': return heightOf(project, isLow ? element.base : element.top)
    case 'stair': return heightOf(project, isLow ? element.from : element.to)
    case 'railing': return sum(heightOf(project, element.base), isLow ? 0 : resolve(project, element.height))
    case 'footing': return sum(heightOf(project, element.top), isLow ? negative(resolve(project, element.depth)) : 0)
    case 'roof': case 'slab': {
      // Only the edges of a sloped roof are known here: its ridge and its underside follow from its slopes.
      const isSloped = element.type === 'roof' && (Object.keys(element.slopes).length > 0 || element.sides !== undefined)
      if (isSloped && bound.kind !== 'top') return undefined
      return sum(heightOf(project, element.top), isLow ? negative(depthOf(project, element)) : 0)
    }
    case 'opening': {
      const wall = find(project.elements, element.wall)
      const { sill, height } = sizesOf(project, element)
      return wall?.type === 'wall' ? sum(sum(heightOf(project, wall.base), sill), isLow ? 0 : height) : undefined
    }
    default: return undefined
  }
}

const negative = (value: number | undefined) => (value === undefined ? undefined : -value)

/** The direction of the path of a wall at one of its ends. */
export function directionAt(wall: Wall, end: 'start' | 'end'): Point {
  const sides = sidesOfWall(wall)
  return (end === 'start' ? sides[0] : sides.at(-1))!.direction
}
