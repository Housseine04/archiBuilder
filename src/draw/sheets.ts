import type { DrawingStyle, Settings } from '../core/types'
import type { Spot } from './types'

export type Format = NonNullable<Settings['sheetFormat']>
/** Where the title block stands. */
export type Place = NonNullable<NonNullable<DrawingStyle['block']>['place']>

/** Landscape sheets in millimetres, with the width of the column or the height of the band that holds the title block. From the smallest to the largest. */
export const SHEETS: Record<Format, { width: number; height: number; column: number; band: number; margin: number }> = {
  A4: { width: 297, height: 210, column: 60, band: 40, margin: 7 },
  A3: { width: 420, height: 297, column: 78, band: 46, margin: 8 },
  A2: { width: 594, height: 420, column: 96, band: 54, margin: 10 },
  A1: { width: 841, height: 594, column: 110, band: 62, margin: 10 },
  A0: { width: 1189, height: 841, column: 120, band: 68, margin: 12 },
}
/** White space around a drawing, in millimetres. */
export const AIR = 5

/** The place left for a drawing or a picture, in millimetres. A picture would hide a title block in its corner: it stops before it. */
export function space(format: Format, place: Place = 'right'): Spot {
  const { width, height, column, band, margin } = SHEETS[format]
  const [across, up] = [width - 2 * margin - 2 * AIR, height - 2 * margin - 2 * AIR]
  return place === 'bottom' ? [across, up - band] : [across - column, up]
}

/** The middle of that place. */
export function middleOf(format: Format, place: Place = 'right'): Spot {
  const { width, height, column, band } = SHEETS[format]
  return place === 'bottom' ? [width / 2, (height + band) / 2] : [(width - column) / 2, height / 2]
}
