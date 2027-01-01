import type { Mark, Spot } from '../../draw/types'
import { FONT, PENS } from '../draft/constants'
import { written } from '../draft/paint'
import type { View } from '../draft/view'
import { FINER, PIXELS } from './constants'

/** Lines or areas that follow each other with the same pen. */
interface Batch {
  ink: Mark['ink']
  colour: string
  isFilled: boolean
  path: Path2D
}

/** The signs of the land, ready to be painted at any place of the screen. */
export interface SignPicture {
  /** Millimetres of paper for one metre, when they were made. */
  mm: number
  batches: Batch[]
  texts: Array<Extract<Mark, { kind: 'text' }>>
}

function signPicture(marks: readonly Mark[], mm: number): SignPicture {
  const batches: Batch[] = []
  const texts: SignPicture['texts'] = []
  for (const mark of marks) {
    if (mark.kind === 'text') {
      texts.push(mark)
      continue
    }
    const isFilled = mark.kind === 'area'
    const colour = ('colour' in mark ? mark.colour : undefined) ?? (isFilled ? PENS[mark.ink].fill : undefined) ?? PENS[mark.ink].colour
    let batch = batches.at(-1)
    if (!batch || batch.ink !== mark.ink || batch.colour !== colour || batch.isFilled !== isFilled) batches.push(batch = { ink: mark.ink, colour, isFilled, path: new Path2D() })
    trace(batch.path, mark)
  }
  return { mm, batches, texts }
}

/** Signs keep their size on the screen: they are made again once the scale is clearly another one. */
export function signsAt(scale: number, make: (mm: number) => Mark[], before: SignPicture | null): SignPicture {
  const mm = FINER ** Math.round(Math.log(scale / PIXELS) / Math.log(FINER))
  return before?.mm === mm ? before : signPicture(make(mm), mm)
}

function trace(path: Path2D, mark: Exclude<Mark, { kind: 'text' }>) {
  if (mark.kind === 'arc') {
    const { centre: [x, y], radius } = mark
    path.moveTo(x + radius, y)
    path.arc(x, y, radius, 0, 2 * Math.PI)
    return
  }
  const run = (points: readonly Spot[], closed: boolean) => {
    points.forEach(([x, y], i) => (i === 0 ? path.moveTo(x, y) : path.lineTo(x, y)))
    if (closed) path.closePath()
  }
  if (mark.kind === 'line') run(mark.points, mark.closed)
  else for (const ring of mark.rings) run(ring, true)
}

/** Lines keep their width whatever the zoom. Texts are written over a halo of paper. */
export function paintSigns(pen: CanvasRenderingContext2D, { mm, batches, texts }: SignPicture, { x, y, scale }: View) {
  const by = scale / mm
  pen.save()
  pen.transform(by, 0, 0, -by, x, y)
  pen.lineJoin = 'round'
  for (const { ink, colour, isFilled, path } of batches) {
    if (isFilled) {
      pen.fillStyle = colour
      pen.fill(path, 'evenodd')
      continue
    }
    const { width, dash } = PENS[ink]
    pen.strokeStyle = colour
    pen.lineWidth = width / by
    pen.setLineDash((dash ?? []).map((length) => length / by))
    pen.stroke(path)
  }
  pen.restore()
  pen.textBaseline = 'alphabetic'
  pen.lineJoin = 'round'
  for (const { at, text, size, align, turned = 0, strong, ink, ...more } of texts) {
    pen.save()
    pen.translate(x + at[0] * by, y - at[1] * by)
    pen.rotate((-turned * Math.PI) / 180)
    pen.textAlign = align === 'centre' ? 'center' : align
    written(pen, [0, 0], text, `${strong ? 600 : 500} ${Math.round(size * PIXELS * LETTERS * 10) / 10}px ${FONT}`, ('colour' in more ? (more.colour as string) : PENS[ink].colour))
    pen.restore()
  }
}

/** On a screen, letters are read from further away than on paper. */
const LETTERS = 1.4
