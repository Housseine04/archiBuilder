import type { Point } from '../../core/types'
import { toPicture, toProject } from '../../sheets/place'
import type { Placed, Size, Spot } from '../../sheets/types'
import { toPlan, toScreen, type View } from '../draft/view'

/** A sheet that is only looked at lies flat on the table: a thousand of its pixels are one unit of the view. */
export const FLAT: Placed = { at: [0, 0], rotation: 0, metresPerPixel: 0.001 }

export const boxOf = ({ width, height }: Size) => ({ minX: 0, minY: 0, maxX: width / 1000, maxY: height / 1000 })

/** From the screen to the pixels of the sheet, and back. */
export const toSheet = (view: View, size: Size, at: Spot): Spot => toPicture(FLAT, size, toPlan(view, at))
export const fromSheet = (view: View, size: Size, at: Point): Spot => toScreen(view, toProject(FLAT, size, at))

export const gap = (a: Spot, b: Spot) => Math.hypot(a[0] - b[0], a[1] - b[1])

/** The nearest place of the sheet that is on it. */
export const inside = ({ width, height }: Size, [x, y]: Spot): Spot => [Math.min(width, Math.max(0, x)), Math.min(height, Math.max(0, y))]
