import { memo } from '../core/memo'
import type { Item, Point } from '../core/types'
import { modelOf } from '../library'
import { boxOf, type Polygon } from '../plan/polygon'

interface SymbolLine { points: Point[]; closed: boolean }

const kept = memo<Item, SymbolLine[] | null>()

/** The symbol of a library item at its place in plan. Null when the library does not know it. */
export const symbolOf = (item: Item): SymbolLine[] | null => kept(item, [], () => {
  const { model, variant, at, rotation, scale = [1, 1, 1] } = item
  const [cos, sin] = [Math.cos((rotation * Math.PI) / 180), Math.sin((rotation * Math.PI) / 180)]
  return modelOf(model)?.symbol(variant).map(({ points, closed }) => ({
    closed,
    points: points.map(([px, py]): Point => {
      const [x, y] = [px * scale[0], py * scale[1]]
      return [at[0] + x * cos - y * sin, at[1] + x * sin + y * cos]
    }),
  })) ?? null
})

/** The rectangle that the symbol fills, turned as the item is. */
export function areaOf(item: Item): Polygon | null {
  const points = symbolOf(item)?.flatMap((one) => one.points)
  if (!points || points.length === 0) return null
  const [cos, sin] = [Math.cos((item.rotation * Math.PI) / 180), Math.sin((item.rotation * Math.PI) / 180)]
  const { minX, minY, maxX, maxY } = boxOf(points.map(([x, y]): Point => [x * cos + y * sin, y * cos - x * sin]))
  const corners: Point[] = [[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY]]
  return { outer: corners.map(([x, y]): Point => [x * cos - y * sin, x * sin + y * cos]), holes: [] }
}
