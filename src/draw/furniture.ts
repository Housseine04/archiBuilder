import type { Item, Point } from '../core/types'
import { modelOf } from '../library'

/** The symbol of a library item at its place in plan. Null when the library does not know it. */
export function symbolOf({ model, variant, at, rotation, scale = [1, 1, 1] }: Item): { points: Point[]; closed: boolean }[] | null {
  const found = modelOf(model)
  if (!found) return null
  const [cos, sin] = [Math.cos((rotation * Math.PI) / 180), Math.sin((rotation * Math.PI) / 180)]
  return found.symbol(variant).map(({ points, closed }) => ({
    closed,
    points: points.map(([px, py]): Point => {
      const [x, y] = [px * scale[0], py * scale[1]]
      return [at[0] + x * cos - y * sin, at[1] + x * sin + y * cos]
    }),
  }))
}
