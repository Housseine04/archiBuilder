import { memo } from '../core/memo'
import type { Item, Point } from '../core/types'
import { modelOf } from '../library'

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
