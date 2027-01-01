import { areaOf } from '../../core/geometry'
import { flatten } from '../../core/path'
import type { Command, Footing, Path, Point } from '../../core/types'
import { clean } from '../../core/values'
import { boxOf, contains, isInBox, longestInside, type Polygon } from '../../plan/polygon'
import { polygonOf } from '../../plan/rings'
import { setAll } from '../panels/common'

/** A rectangle in an outline, from its left and its lowest sides as the plan shows them. */
export interface Rectangle {
  left: number
  low: number
  width: number
  depth: number
}

export const placeOf = (outline: Path) => boxOf(flatten(outline, true))

export function rectangleIn(outline: Path, { left, low, width, depth }: Rectangle): Path {
  const { minX, minY } = placeOf(outline)
  const [x, y] = [minX + left, minY + low]
  return { points: ([[x, y], [x + width, y], [x + width, y + depth], [x, y + depth]] as const).map(([a, b]): Point => [clean(a), clean(b)]) }
}

/** Two lines nearer than this touch each other, in metres. */
const TOUCHING = 1e-3

/** Why a rectangle cannot be a hole of a footing, in French, or null. */
export function holeProblem({ outline, holes = [] }: Footing, rectangle: Rectangle): string | null {
  if (rectangle.width <= 0 || rectangle.depth <= 0) return 'Il faut une largeur et une profondeur supérieures à zéro.'
  const corners = rectangleIn(outline, rectangle).points
  if (!isWithin(polygonOf(outline), corners)) return "Le vide doit rester à l'intérieur du contour."
  const around = boxOf(corners)
  if (!isWithin(polygonOf(outline, holes), corners) || holes.some((hole) => flatten(hole, true).some((point) => isInBox(around, point)))) return 'Ce vide en touche un autre.'
  return null
}

const isWithin = (place: Polygon | null, corners: readonly Point[]) => place !== null && corners.every((from, i) => {
  const to = corners[(i + 1) % corners.length]!
  const long = Math.hypot(to[0] - from[0], to[1] - from[1])
  const [start, end] = longestInside(place, from, [(to[0] - from[0]) / long, (to[1] - from[1]) / long], 0, long) ?? [0, 0]
  return contains(place, from, -TOUCHING) && end - start > long - TOUCHING
})

export const addHole = (footing: Footing, hole: Path): Command[] => setAll('elements', [footing], ['holes'], [...(footing.holes ?? []), hole])

export function removeHole(footing: Footing, index: number): Command[] {
  const left = (footing.holes ?? []).filter((_, i) => i !== index)
  return setAll('elements', [footing], ['holes'], left.length > 0 ? left : null)
}

/** In square metres, without its holes. */
export const netArea = ({ outline, holes = [] }: Footing): number =>
  clean(Math.abs(areaOf(outline)) - holes.reduce((sum, hole) => sum + Math.abs(areaOf(hole)), 0))
