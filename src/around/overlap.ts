import { union } from '../plan/arrangement'
import { area, boxesMeet, boxOf, type Polygon } from '../plan/polygon'

const total = (polygons: readonly Polygon[]) => polygons.reduce((sum, one) => sum + area(one), 0)
const box = (polygons: readonly Polygon[]) => boxOf(polygons.flatMap(({ outer }) => outer))

/** How much of an outline another one covers: in square metres, and as a share of the first. */
export function overlap(of: readonly Polygon[], by: readonly Polygon[]): { area: number; share: number } {
  if (of.length === 0 || by.length === 0 || !boxesMeet(box(of), box(by))) return { area: 0, share: 0 }
  const own = total(union(of))
  const common = Math.max(0, own + total(union(by)) - total(union([...of, ...by])))
  return { area: common, share: Math.min(1, common / own) }
}
