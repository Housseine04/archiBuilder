import { decimal } from '../../core/french'
import type { BoardState, Entry, Overlay } from '../../edit/types'
import { COLOUR, FONT } from './constants'
import { disc, type Name } from './paint'
import { toScreen, type Spot, type View } from './view'
import { overlap, type Around } from './where'

type Canvas = CanvasRenderingContext2D
type Of<K extends Overlay['kind']> = Extract<Overlay, { kind: K }>

/** In pixels. */
const LABEL = { high: 24, padding: 7, size: 13 }
const AWAY = 20
const TICK = 5
const HANDLE = 8
/** The ring around a corner that is not closed. */
const FAULT = 14
/** Up and to the left of the tip: the hand comes from below. */
const TAG = { x: -18, y: -30 }
/** Between two figures. */
const GAP = 4
/** Further than this, a figure says no more what it measures. */
const FURTHEST = 110
/** Between the name of a room and the frame that shows that it is taken. */
const FRAME = 6

/** A figure on the plan that opens its field when it is touched. */
export interface Figure extends Around {
  field: string
}

export function figureText(value: number, unit: Entry['unit']): string {
  if (unit === 'deg') return `${String(Math.round(value * 10) / 10).replace('.', ',')}°`
  return unit === 'count' ? String(Math.round(value)) : `${decimal(value)} m`
}

/** What is being made, over the plan. Gives back the figures that can be touched. */
export function paintOverlay(pen: Canvas, { overlay, entries }: Pick<BoardState, 'overlay' | 'entries'>, view: View, tip: Spot | null, names: readonly Name[]): Figure[] {
  pen.lineJoin = 'round'
  pen.lineCap = 'round'
  for (const one of overlay) if (one.kind === 'ghost') paintGhost(pen, one, view)
  for (const one of overlay) if (one.kind === 'line') paintLine(pen, one, view, names)
  const shown = overlay.flatMap((one) => (one.kind === 'measure' ? [one] : []))
  /** What a figure may not cover. */
  const taken = overlay.flatMap((one): Around[] => {
    if (one.kind !== 'handle') return []
    const [x, y] = toScreen(view, one.at)
    return [{ left: x - HANDLE, top: y - HANDLE, right: x + HANDLE, bottom: y + HANDLE }]
  })
  // The figures come over the lines of all the dimensions.
  const figures = shown.map((one) => paintMeasure(pen, one, entries, view, taken)).flatMap((write) => write())
  for (const one of overlay) if (one.kind === 'handle') paintHandle(pen, one, view)
  for (const one of overlay) if (one.kind === 'snap') paintSnap(pen, one, view)
  for (const one of overlay) if (one.kind === 'fault') paintFault(pen, one, view)
  // While something follows the hand, the figures that no line on the plan already carries are beside the tip.
  const isMade = overlay.some((one) => one.kind === 'ghost' || (one.kind === 'line' && one.look === 'axis'))
  const rest = entries.filter(({ field, value }) => value !== null && !shown.some((one) => one.field === field))
  if (tip && isMade && rest.length > 0) paintTag(pen, rest.map(({ value, unit }) => figureText(value!, unit)).join('    '), tip, figures)
  return figures
}

function trace(pen: Canvas, points: ReadonlyArray<readonly [number, number]>, closed: boolean, view: View) {
  points.forEach((point, i) => {
    const [x, y] = toScreen(view, point)
    if (i === 0) pen.moveTo(x, y)
    else pen.lineTo(x, y)
  })
  if (closed) pen.closePath()
}

function paintGhost(pen: Canvas, { rings, isRefused }: Of<'ghost'>, view: View) {
  const colour = isRefused ? COLOUR.refused : COLOUR.accent
  pen.beginPath()
  for (const ring of rings) trace(pen, ring, true, view)
  pen.globalAlpha = 0.16
  pen.fillStyle = colour
  pen.fill('evenodd')
  pen.globalAlpha = 1
  pen.strokeStyle = colour
  pen.lineWidth = 1.5
  pen.setLineDash(isRefused ? [6, 4] : [])
  pen.stroke()
  pen.setLineDash([])
}

const LOOKS: Record<Of<'line'>['look'], { width: number; dash: number[]; alpha: number }> = {
  axis: { width: 1.2, dash: [12, 4, 2, 4], alpha: 1 },
  guide: { width: 0.9, dash: [4, 5], alpha: 0.75 },
  hovered: { width: 2, dash: [], alpha: 0.45 },
  selected: { width: 2.2, dash: [], alpha: 1 },
}

function paintLine(pen: Canvas, { points, closed, look }: Of<'line'>, view: View, names: readonly Name[]) {
  const { width, dash, alpha } = LOOKS[look]
  pen.beginPath()
  // The mark of a room goes around its name, and not over it.
  const name = closed && names.find(({ at }) => at.every((value, i) => Math.abs(points.reduce((sum, point) => sum + point[i]!, 0) / points.length - value) < 1e-3))
  if (name) pen.rect(name.minX - FRAME, name.minY - FRAME, name.maxX - name.minX + 2 * FRAME, name.maxY - name.minY + 2 * FRAME)
  else trace(pen, points, closed, view)
  pen.strokeStyle = COLOUR.accent
  pen.lineWidth = width
  pen.globalAlpha = alpha
  pen.setLineDash(dash)
  pen.stroke()
  pen.setLineDash([])
  pen.globalAlpha = 1
}

function paintFault(pen: Canvas, { at }: Of<'fault'>, view: View) {
  const [x, y] = toScreen(view, at)
  pen.beginPath()
  pen.arc(x, y, FAULT, 0, 2 * Math.PI)
  pen.lineWidth = 2
  pen.strokeStyle = COLOUR.refused
  pen.stroke()
}

/** Each reason has its own sign, as in other drawing programs. */
function paintSnap(pen: Canvas, { at, to }: Of<'snap'>, view: View) {
  const [x, y] = toScreen(view, at)
  const r = 6
  pen.beginPath()
  if (to === 'end') pen.rect(x - r, y - r, 2 * r, 2 * r)
  else if (to === 'middle') {
    pen.moveTo(x, y - r - 1)
    pen.lineTo(x + r + 1, y + r)
    pen.lineTo(x - r - 1, y + r)
    pen.closePath()
  } else if (to === 'crossing') {
    pen.moveTo(x - r, y - r)
    pen.lineTo(x + r, y + r)
    pen.moveTo(x + r, y - r)
    pen.lineTo(x - r, y + r)
  } else if (to === 'alignment') {
    pen.moveTo(x - r - 2, y)
    pen.lineTo(x + r + 2, y)
    pen.moveTo(x, y - r - 2)
    pen.lineTo(x, y + r + 2)
  } else if (to === 'angle') {
    pen.moveTo(x - r, y - r - 1)
    pen.lineTo(x - r, y + r)
    pen.lineTo(x + r + 1, y + r)
  } else {
    pen.arc(x, y, to === 'close' ? r + 3 : r, 0, 2 * Math.PI)
  }
  pen.strokeStyle = COLOUR.sheet
  pen.lineWidth = 4.5
  pen.stroke()
  pen.strokeStyle = COLOUR.accent
  pen.lineWidth = 1.8
  pen.stroke()
  if (to !== 'close') return
  disc(pen, [x, y], 3)
  pen.fillStyle = COLOUR.accent
  pen.fill()
}

function paintHandle(pen: Canvas, { at, shape }: Of<'handle'>, view: View) {
  const [x, y] = toScreen(view, at)
  pen.beginPath()
  if (shape === 'side') pen.rect(x - 5, y - 5, 10, 10)
  else pen.arc(x, y, shape === 'point' ? 6 : 9, 0, 2 * Math.PI)
  pen.fillStyle = COLOUR.sheet
  pen.fill()
  pen.strokeStyle = COLOUR.accent
  pen.lineWidth = 1.6
  pen.stroke()
  if (shape === 'bend') {
    // A bow between its two ends.
    pen.beginPath()
    pen.moveTo(x - 5, y + 2.5)
    pen.quadraticCurveTo(x, y - 6.5, x + 5, y + 2.5)
    pen.lineWidth = 1.2
    pen.stroke()
  }
  if (shape !== 'turn') return
  // A turning arrow.
  pen.beginPath()
  pen.arc(x, y, 4, -Math.PI * 0.35, Math.PI * 1.2)
  pen.moveTo(x + 5, y - 5)
  pen.lineTo(x + 1.8, y - 3.6)
  pen.lineTo(x + 4.6, y - 1)
  pen.lineWidth = 1.2
  pen.stroke()
}

/** A dimension beside what it measures. Its figure is written afterwards, in a frame when it can be typed. */
function paintMeasure(pen: Canvas, { from, to, value, field }: Of<'measure'>, entries: readonly Entry[], view: View, taken: Around[]): () => Figure[] {
  const entry = entries.find((one) => one.field === field)
  const [a, b] = [toScreen(view, from), toScreen(view, to)]
  const length = Math.hypot(b[0] - a[0], b[1] - a[1])
  // Above, or to the left of what goes up.
  const [dx, dy] = length === 0 ? [1, 0] : [(b[0] - a[0]) / length, (b[1] - a[1]) / length]
  const side = dx > 0.05 || (Math.abs(dx) <= 0.05 && dy < 0) ? 1 : -1
  const [nx, ny] = [dy * side, -dx * side]
  const aside = ([x, y]: Spot, by: number): Spot => [x + nx * by, y + ny * by]
  const [start, end] = [aside(a, AWAY), aside(b, AWAY)]
  pen.strokeStyle = COLOUR.accent
  pen.lineWidth = 0.9
  pen.beginPath()
  pen.moveTo(...start)
  pen.lineTo(...end)
  for (const [x, y] of [start, end]) {
    const [tx, ty] = [(dx + nx) * TICK * 0.7, (dy + ny) * TICK * 0.7]
    pen.moveTo(x - tx, y - ty)
    pen.lineTo(x + tx, y + ty)
    pen.moveTo(x - nx * (AWAY - 6), y - ny * (AWAY - 6))
    pen.lineTo(x + nx * TICK, y + ny * TICK)
  }
  pen.stroke()
  const text = figureText(value, entry?.unit ?? 'm')
  pen.font = `500 ${LABEL.size}px ${FONT}`
  const wide = pen.measureText(text).width + 2 * LABEL.padding
  const deep = (Math.abs(nx) * wide + Math.abs(ny) * LABEL.high) / 2
  const isShort = Math.abs(dx) * wide + Math.abs(dy) * LABEL.high + 8 > length
  const boxAt = (out: number) => {
    const [x, y] = aside([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], out)
    return { left: x - wide / 2, top: y - LABEL.high / 2, right: x + wide / 2, bottom: y + LABEL.high / 2 }
  }
  // A short dimension carries its figure further out. The others keep it clear of what they measure. It can also go to the other side.
  let box = boxAt(isShort ? AWAY + 8 + deep : Math.max(AWAY, deep + GAP))
  const isTaken = () => taken.some((one) => overlap(box, one, GAP))
  for (let out = AWAY + deep; out < FURTHEST && isTaken(); out += GAP) {
    box = boxAt(out)
    if (isTaken()) box = boxAt(-out)
  }
  taken.push(box)
  return () => {
    pen.font = `500 ${LABEL.size}px ${FONT}`
    pen.fillStyle = COLOUR.sheet
    pen.fillRect(box.left, box.top, wide, LABEL.high)
    if (entry) {
      pen.strokeStyle = COLOUR.accent
      pen.lineWidth = 1
      pen.strokeRect(box.left, box.top, wide, LABEL.high)
    }
    pen.fillStyle = COLOUR.accent
    pen.textAlign = 'center'
    pen.textBaseline = 'middle'
    pen.fillText(text, (box.left + box.right) / 2, (box.top + box.bottom) / 2 + 0.5)
    return entry ? [{ field: entry.field, ...box }] : []
  }
}

/** Beside the tip, where it covers no other figure. */
function paintTag(pen: Canvas, text: string, [x, y]: Spot, figures: readonly Figure[]) {
  pen.font = `500 ${LABEL.size}px ${FONT}`
  const wide = pen.measureText(text).width + 2 * LABEL.padding
  const isFree = ([left, top]: Spot) => !figures.some((one) => overlap({ left, top, right: left + wide, bottom: top + LABEL.high }, one, GAP))
  const places = [[x + TAG.x - wide, y + TAG.y], [x - TAG.x, y + TAG.y], [x + TAG.x - wide, y + 2 * TAG.y - GAP], [x - TAG.x, y + 2 * TAG.y - GAP]]
    .map(([left, top]): Spot => [Math.max(GAP, left!), Math.max(GAP, top!)])
  const [left, top] = places.find(isFree) ?? places[0]!
  pen.fillStyle = COLOUR.accent
  pen.fillRect(left, top, wide, LABEL.high)
  pen.fillStyle = COLOUR.sheet
  pen.textAlign = 'left'
  pen.textBaseline = 'middle'
  pen.fillText(text, left + LABEL.padding, top + LABEL.high / 2 + 0.5)
}
