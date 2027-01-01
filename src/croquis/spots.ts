import type { Spot } from '../draw/types'

/** Where a croquis stands on its sheet: its bottom left corner in millimetres, y up, and its size compared with A3. */
export interface Place {
  at: Spot
  scale: number
  /** Of the sheet. */
  height: number
}

/** From the croquis, y up, to its sheet, y down. Both are in millimetres. */
export const toSheet = ({ at, scale, height }: Place, [x, y]: Spot): Spot => [at[0] + x * scale, height - at[1] - y * scale]
export const toCroquis = ({ at, scale, height }: Place, [x, y]: Spot): Spot => [(x - at[0]) / scale, (height - y - at[1]) / scale]
