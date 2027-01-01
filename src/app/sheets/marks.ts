import type { Point } from '../../core/types'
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

export function paintNote(pen: Pen, at: readonly Point[], { text, isStrong, isApart }: Look) {
  const colour = isApart ? COLOUR.refused : COLOUR.accent
  pen.strokeStyle = pen.fillStyle = colour
  pen.lineWidth = isStrong ? 2.2 : 1.3
  pen.setLineDash([])
  const [a, b] = at
  if (!a) return
  if (b) {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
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
    // A short line under a long text says nothing: the text goes beside it.
    tag(pen, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], text, colour, isStrong, long > 56 ? 0 : 18)
  } else {
    pen.beginPath()
    pen.arc(...a, isStrong ? 6 : 4, 0, 2 * Math.PI)
    pen.fill()
    tag(pen, a, text, colour, isStrong, 18)
  }
}

function tag(pen: Pen, [x, y]: Point, text: string, colour: string, isStrong: boolean, away: number) {
  if (text === '') return
  pen.font = `500 ${SIZE}px ${FONT}`
  pen.textAlign = 'center'
  pen.textBaseline = 'middle'
  const width = pen.measureText(text).width + 12
  const height = SIZE + 9
  pen.fillStyle = isStrong ? colour : COLOUR.sheet
  pen.fillRect(x - width / 2, y + away - height / 2, width, height)
  pen.strokeStyle = colour
  pen.lineWidth = 1
  pen.strokeRect(x - width / 2, y + away - height / 2, width, height)
  pen.fillStyle = isStrong ? COLOUR.sheet : colour
  pen.fillText(text, x, y + away + 0.5)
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
