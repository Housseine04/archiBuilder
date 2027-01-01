import type { Point } from '../../core/types'
import { COLOUR, FONT } from '../draft/constants'
import type { Pen } from '../sheets/lightbox'
import type { Mark } from './marks'

/** In pixels of the screen. */
const LINE = { figure: 1, done: 1, waiting: 2.5, uncertain: 2.5, chosen: 4 }
const DOT = 4
const TEXT = 12

const HUES: Record<Mark['state'], string> = { done: COLOUR.quiet, waiting: COLOUR.accent, uncertain: COLOUR.refused }

/** One mark over the sheet. `to` goes from the pixels of the sheet to those of the screen. */
export function paintMark(pen: Pen, mark: Mark, isChosen: boolean, to: (at: Point) => Point) {
  const colour = HUES[mark.state]
  pen.strokeStyle = pen.fillStyle = colour
  pen.lineWidth = isChosen ? LINE.chosen : mark.isFigure && mark.state === 'waiting' ? LINE.figure : LINE[mark.state]
  pen.lineJoin = 'round'
  pen.setLineDash(mark.state === 'uncertain' && !isChosen ? [7, 4] : [])
  pen.globalAlpha = mark.state === 'done' ? 0.55 : 0.9
  for (const line of mark.lines) {
    pen.beginPath()
    line.map(to).forEach(([x, y], i) => (i === 0 ? pen.moveTo(x, y) : pen.lineTo(x, y)))
    pen.stroke()
  }
  pen.setLineDash([])
  const [x, y] = to(mark.at)
  if (mark.lines.length === 0) {
    pen.beginPath()
    pen.arc(x, y, isChosen ? DOT * 1.8 : DOT, 0, 2 * Math.PI)
    pen.fill()
  }
  pen.globalAlpha = 1
  // Every text at once would hide the sheet that it has to be compared with.
  if (!isChosen || mark.text === '') return
  pen.font = `500 ${TEXT + 2}px ${FONT}`
  pen.textAlign = 'center'
  pen.textBaseline = 'middle'
  const width = pen.measureText(mark.text).width + 14
  pen.fillRect(x - width / 2, y + 14, width, TEXT + 12)
  pen.fillStyle = COLOUR.sheet
  pen.fillText(mark.text, x, y + 14 + (TEXT + 12) / 2 + 0.5)
}
