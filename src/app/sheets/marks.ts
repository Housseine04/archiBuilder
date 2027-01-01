import type { Point } from '../../core/types'
import type { Box } from '../../plan/polygon'
import { COLOUR, FONT } from '../draft/constants'
import type { Pen } from './lightbox'

/** What is written over a sheet keeps its size on the screen. Places are in pixels of the screen. */

interface Look {
  text: string
  /** It is looked at, or being made. */
  isStrong: boolean
  /** The sheet measures something else than what it says. */
  isApart: boolean
}

const SIZE = 13
/** Between two texts, in pixels. */
const APART = 4

const colourOf = ({ isApart }: Look) => (isApart ? COLOUR.refused : COLOUR.accent)
const lengthOf = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1])

/** The line from one end to the other of what is measured, or the dot where it is written. */
export function paintNote(pen: Pen, at: readonly Point[], look: Look) {
  const { isStrong } = look
  pen.strokeStyle = pen.fillStyle = colourOf(look)
  pen.lineWidth = isStrong ? 2.2 : 1.3
  pen.setLineDash([])
  const [a, b] = at
  if (!a) return
  if (b) {
    const long = lengthOf(a, b) || 1
    const [nx, ny] = [-(b[1] - a[1]) / long, (b[0] - a[0]) / long]
    const end = isStrong ? 9 : 6
    pen.beginPath()
    pen.moveTo(...a)
    pen.lineTo(...b)
    for (const [x, y] of [a, b]) {
      pen.moveTo(x - nx * end, y - ny * end)
      pen.lineTo(x + nx * end, y + ny * end)
    }
    pen.stroke()
  } else {
    pen.beginPath()
    pen.arc(...a, isStrong ? 6 : 4, 0, 2 * Math.PI)
    pen.fill()
  }
}

/** Its text, unless it would cover one that is there: that one shows when the sheet is seen from nearer. */
export function paintTag(pen: Pen, [a, b = a]: readonly Point[], look: Look, there: Box[] = []) {
  const { text, isStrong } = look
  if (text === '' || !a || !b) return
  // A short line under a long text says nothing: the text goes beside it.
  const away = lengthOf(a, b) > 56 ? 0 : 18
  const [x, y] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + away]
  pen.font = `500 ${SIZE}px ${FONT}`
  pen.textAlign = 'center'
  pen.textBaseline = 'middle'
  const width = pen.measureText(text).width + 12
  const height = SIZE + 9
  const own = { minX: x - width / 2, minY: y - height / 2, maxX: x + width / 2, maxY: y + height / 2 }
  if (there.some((one) => own.minX < one.maxX + APART && one.minX < own.maxX + APART && own.minY < one.maxY + APART && one.minY < own.maxY + APART)) return
  there.push(own)
  const colour = colourOf(look)
  pen.fillStyle = isStrong ? colour : COLOUR.sheet
  pen.fillRect(own.minX, own.minY, width, height)
  pen.strokeStyle = colour
  pen.lineWidth = 1
  pen.strokeRect(own.minX, own.minY, width, height)
  pen.fillStyle = isStrong ? COLOUR.sheet : colour
  pen.fillText(text, x, y + 0.5)
}

/** A place to take and pull. */
export function paintHandle(pen: Pen, at: Point, isHeld: boolean) {
  pen.beginPath()
  pen.arc(...at, isHeld ? 5 : 10, 0, 2 * Math.PI)
  pen.fillStyle = isHeld ? COLOUR.accent : COLOUR.sheet
  pen.fill()
  pen.strokeStyle = COLOUR.accent
  pen.lineWidth = 2
  pen.stroke()
}

/** What is around the sheet. */
export const TABLE = '#e6e2d8'

export function clear(pen: Pen, { width, height }: { width: number; height: number }, colour: string) {
  pen.fillStyle = colour
  pen.fillRect(0, 0, width, height)
}
