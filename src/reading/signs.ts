import { blots, type Blot, type Ink } from './ink'
import type { Box } from './types'

/** A letter or a digit. `size` is its height, whichever way it is turned. */
export interface Sign {
  box: Box
  size: number
}

/** Smaller than this, in pixels, nothing can be read even once enlarged. */
const SMALLEST = 5
/** A share of the longest side of the sheet: larger than this is a shape. */
const LARGEST = 0.03
/** Longer than this for its width is a dash, a tick or a hatch. */
const LONGEST = 8
/** A letter covers more of its box than the outline of a piece of furniture. */
const FILLED = 0.16
/** Signs of a figure or a word stand close together, and have about the same height. */
const BESIDE = 1.7
const ALIKE = 1.8

/** The figures and words of a sheet: small thick signs that stand in groups. */
export function signsOf(ink: Ink): Sign[] {
  const most = LARGEST * Math.max(ink.width, ink.height)
  const alone = blots(ink).flatMap(({ box, count }: Blot): Sign[] => {
    const [wide, high] = [box[2] - box[0], box[3] - box[1]]
    const size = Math.max(wide, high)
    const isSign = size >= SMALLEST && size <= most && size / Math.min(wide, high) <= LONGEST && count / (wide * high) >= FILLED
    return isSign ? [{ box, size }] : []
  })
  const cells = new Map<string, Sign[]>()
  const step = most * BESIDE
  const cell = ({ box }: Sign) => [Math.floor(middle(box)[0] / step), Math.floor(middle(box)[1] / step)] as const
  for (const sign of alone) {
    const key = cell(sign).join()
    const there = cells.get(key)
    if (there) there.push(sign)
    else cells.set(key, [sign])
  }
  return alone.filter((sign) => {
    const [column, row] = cell(sign)
    const [x, y] = middle(sign.box)
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const isGrouped = cells.get(`${column + i},${row + j}`)?.some((other) => {
        if (other === sign) return false
        const [there, most] = [middle(other.box), Math.max(sign.size, other.size)]
        return most / Math.min(sign.size, other.size) <= ALIKE && Math.hypot(there[0] - x, there[1] - y) <= BESIDE * most
      })
      if (isGrouped) return true
    }
    return false
  })
}

const middle = ([left, top, right, bottom]: Box) => [(left + right) / 2, (top + bottom) / 2] as const
