import { flatten } from '../core/path'
import type { Path, Point } from '../core/types'
import { signedArea, type Polygon } from './polygon'

/** The place inside an outline and outside its holes. Null when the outline encloses nothing. */
export function polygonOf(outline: Path, holes: Path[] = []): Polygon | null {
  const outer = ring(outline, 1)
  if (!outer) return null
  return { outer, holes: holes.flatMap((hole) => [ring(hole, -1) ?? []]).filter((points) => points.length > 0) }
}

function ring(path: Path, turn: 1 | -1): Point[] | null {
  const points = flatten(path, true)
  const size = signedArea(points)
  if (Math.abs(size) < 1e-9) return null
  return Math.sign(size) === turn ? points : points.reverse()
}
