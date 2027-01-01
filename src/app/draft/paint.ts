import type { Ink, Mark, Spot } from '../../draw/types'
import type { Point } from '../../core/types'
import type { Box } from '../../plan/polygon'
import { COLOUR, FONT, PENS } from './constants'
import { PAPER, type Label } from './picture'
import { toPlan, toScreen, type Size, type View } from './view'

type Canvas = CanvasRenderingContext2D

/** Marks that one stroke or one fill draws together, in the order of the drawing. */
interface Batch {
  ink: Ink
  fill: string | null
  path: Path2D
}

const ORDER = Object.keys(PENS)

export function batchesOf(marks: readonly Mark[]): Batch[] {
  const batches: Batch[] = []
  for (const mark of [...marks].sort((a, b) => ORDER.indexOf(a.ink) - ORDER.indexOf(b.ink))) {
    if (mark.kind === 'text') continue
    const { ink } = mark
    const fill = mark.kind === 'area' ? mark.colour ?? PENS[ink].fill ?? PENS[ink].colour : null
    let batch = batches.at(-1)
    if (batch?.ink !== ink || batch.fill !== fill) batches.push(batch = { ink, fill, path: new Path2D() })
    trace(batch.path, mark)
  }
  return batches
}

function trace(path: Path2D, mark: Exclude<Mark, { kind: 'text' }>) {
  if (mark.kind === 'line') run(path, mark.points, mark.closed)
  else if (mark.kind === 'area') for (const ring of mark.rings) run(path, ring, true)
  else {
    const { centre: [x, y], radius, from, to } = mark
    const [start, end] = [(from * Math.PI) / 180, (to * Math.PI) / 180]
    path.moveTo(x + radius * Math.cos(start), y + radius * Math.sin(start))
    path.arc(x, y, radius, start, end)
  }
}

function run(path: Path2D, points: readonly Spot[], closed: boolean) {
  points.forEach(([x, y], i) => (i === 0 ? path.moveTo(x, y) : path.lineTo(x, y)))
  if (closed) path.closePath()
}

/** Draws batches at their true place. Lines keep their width whatever the zoom. */
export function paintBatches(pen: Canvas, batches: readonly Batch[], { x, y, scale }: View, ratio: number, only?: { fill: string }) {
  const by = scale / PAPER
  pen.setTransform(by * ratio, 0, 0, -by * ratio, x * ratio, y * ratio)
  pen.lineJoin = 'round'
  for (const { ink, fill, path } of batches) {
    if (fill !== null) {
      pen.fillStyle = only?.fill ?? fill
      pen.fill(path, 'evenodd')
      continue
    }
    const { width, colour, dash } = PENS[ink]
    pen.strokeStyle = only?.fill ?? colour
    pen.lineWidth = width / by
    pen.setLineDash((dash ?? []).map((length) => length / by))
    pen.stroke(path)
  }
  pen.setLineDash([])
  pen.setTransform(ratio, 0, 0, ratio, 0, 0)
}

/** Metres between two points of the grid, and the least room between them in pixels. */
const GRID = [0.1, 0.5, 1, 5, 10, 50]
const SPARSE = 26

/** A quiet grid of points, so that an empty sheet already has a scale. */
export function paintGrid(pen: Canvas, view: View, { width, height }: Size) {
  const step = GRID.find((one) => one * view.scale >= SPARSE) ?? GRID.at(-1)!
  const [left, top] = toPlan(view, [0, 0])
  const [right, bottom] = toPlan(view, [width, height])
  pen.fillStyle = COLOUR.grid
  for (let i = Math.ceil(left / step); i * step <= right; i++) {
    for (let j = Math.ceil(bottom / step); j * step <= top; j++) {
      const [x, y] = toScreen(view, [i * step, j * step])
      pen.fillRect(Math.round(x) - 0.75, Math.round(y) - 0.75, 1.5, 1.5)
    }
  }
}

/** Letters in pixels: they follow the zoom between these sizes. */
const LETTERS = { least: 10.5, most: 15, metres: 0.23 }
/** Free space kept between two names, in pixels. */
const APART = 5
const BADGE = 9
const DOT = 2.5

/** Where the name of a room is written, in pixels, and the point of the plan that it belongs to. */
export interface Name extends Box {
  at: Point
}

/** Gives the places of the names, which are wider than their points. */
export function paintLabels(pen: Canvas, labels: readonly Label[], view: View): Name[] {
  const size = Math.min(LETTERS.most, Math.max(LETTERS.least, view.scale * LETTERS.metres))
  const fonts = { name: `500 ${size}px ${FONT}`, figure: `400 ${size * 0.9}px ${FONT}`, section: `600 ${size + 2}px ${FONT}` }
  pen.textAlign = 'center'
  pen.textBaseline = 'middle'
  pen.lineJoin = 'round'
  const taken: Box[] = []
  const names: Name[] = []
  const widthOf = (text: string, font: string) => {
    pen.font = font
    return pen.measureText(text).width
  }
  /** Whether a line of text has its own place, which it then keeps. */
  const hasPlace = ([x, y]: Spot, text: string, font: string) => {
    const half = widthOf(text, font) / 2
    const box = { minX: x - half, minY: y - size / 2, maxX: x + half, maxY: y + size / 2 }
    const isFree = !taken.some((one) => box.minX < one.maxX + APART && box.maxX > one.minX - APART && box.minY < one.maxY && box.maxY > one.minY)
    if (isFree) taken.push(box)
    return isFree
  }
  // What is asked and where it is cut are always shown, so that the names give way.
  for (const { at, look } of labels) {
    if (look === 'room') continue
    const [x, y] = toScreen(view, at)
    taken.push({ minX: x - BADGE, minY: y - BADGE, maxX: x + BADGE, maxY: y + BADGE })
  }
  const rooms = labels.filter(({ look }) => look === 'room').map((label) => {
    const [x, y] = toScreen(view, label.at)
    const name = [x, y - size * 0.62] as const
    return { ...label, centre: [x, y] as const, name, isNamed: hasPlace(name, label.text, fonts.name), under: [x, y + size * 0.62] as const }
  })
  // From far away a name that has no place of its own is a dot, until one comes nearer.
  for (const { isNamed, isIncomplete, centre } of rooms) {
    if (isNamed) continue
    disc(pen, centre, DOT)
    pen.fillStyle = isIncomplete ? COLOUR.incomplete : COLOUR.quiet
    pen.fill()
  }
  for (const { at, text, figure = '', isIncomplete, centre, name, isNamed, under } of rooms) {
    if (!isNamed) continue
    // The figure gives its place to the names. What is incomplete is then said by the colour of the name.
    const isShown = hasPlace(under, figure, fonts.figure)
    const half = Math.max(widthOf(text, fonts.name), isShown ? widthOf(figure, fonts.figure) : 0) / 2
    names.push({ at, minX: centre[0] - half, maxX: centre[0] + half, minY: name[1] - size / 2, maxY: (isShown ? under : name)[1] + size / 2 })
    written(pen, name, text, fonts.name, isIncomplete && !isShown ? COLOUR.incomplete : COLOUR.ink)
    if (isShown) written(pen, under, figure, fonts.figure, isIncomplete ? COLOUR.incomplete : COLOUR.quiet)
  }
  for (const { at, text, look } of labels) {
    if (look === 'unknown') paintBadge(pen, toScreen(view, at), text)
    else if (look === 'section') written(pen, toScreen(view, at), text, fonts.section, COLOUR.accent)
  }
  return names
}

/** On a halo of paper, so that it can be read over the lines. */
export function written(pen: Canvas, [x, y]: Spot, text: string, font: string, colour: string) {
  pen.font = font
  pen.strokeStyle = COLOUR.sheet
  pen.lineWidth = 4
  pen.strokeText(text, x, y)
  pen.fillStyle = colour
  pen.fillText(text, x, y)
}

function paintBadge(pen: Canvas, [x, y]: Spot, text: string) {
  disc(pen, [x, y], BADGE)
  pen.fillStyle = COLOUR.sheet
  pen.fill()
  pen.strokeStyle = COLOUR.incomplete
  pen.lineWidth = 1.5
  pen.stroke()
  pen.fillStyle = COLOUR.incomplete
  pen.font = `600 12px ${FONT}`
  pen.fillText(text, x, y + 0.5)
}

export function disc(pen: Canvas, [x, y]: Point, radius: number) {
  pen.beginPath()
  pen.arc(x, y, radius, 0, 2 * Math.PI)
}
