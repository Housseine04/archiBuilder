import { areaOf } from '../../core/geometry'
import { flatten } from '../../core/path'
import type { Command, Footing, Path, Point } from '../../core/types'
import { clean } from '../../core/values'
import { boxOf } from '../../plan/polygon'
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

/** Why a rectangle cannot be a hole of an outline, in French, or null. */
export function holeProblem(outline: Path, { left, low, width, depth }: Rectangle): string | null {
  const { minX, maxX, minY, maxY } = placeOf(outline)
  if (width <= 0 || depth <= 0) return 'Il faut une largeur et une profondeur supérieures à zéro.'
  if (left <= 0 || low <= 0 || left + width >= maxX - minX || low + depth >= maxY - minY) return 'Le vide doit rester à l’intérieur du contour.'
  return null
}

export const addHole = (footing: Footing, hole: Path): Command[] => setAll('elements', [footing], ['holes'], [...(footing.holes ?? []), hole])

export function removeHole(footing: Footing, index: number): Command[] {
  const left = (footing.holes ?? []).filter((_, i) => i !== index)
  return setAll('elements', [footing], ['holes'], left.length > 0 ? left : null)
}

/** In square metres, without its holes. */
export const netArea = ({ outline, holes = [] }: Footing): number =>
  clean(Math.abs(areaOf(outline)) - holes.reduce((sum, hole) => sum + Math.abs(areaOf(hole)), 0))
