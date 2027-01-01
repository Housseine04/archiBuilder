import type { Grey } from '../sheets/raster'
import { inkOf, type Ink } from './ink'
import { drawingPane } from './pane'
import { signsOf, type Sign } from './signs'
import { BLOCK, blocksOf, LONGEST_SIDE, MOST_BLOCKS, MOST_PARTS } from './tokens'
import type { Box, Part, Views } from './types'

/** Height of a digit on a picture, in pixels: what is aimed at, and the least that can be read. */
const GOOD = 22
const READABLE = 11
/** From this height on, the overview is enough. */
const CLEAR = 15
/** Enlarging more only blurs. */
const MOST_ZOOM = 3
/** What a figure counts for when it is just large enough to be read, and how many scales are tried up to the good one. */
const JUST = 0.8
const SCALES = 6
/** Shapes of a part in blocks, without the strip of its code. Each one with its strip uses what Claude reads without shrinking. */
const SHAPES = [[39, 39], [45, 33], [33, 46], [56, 27], [28, 55]] as const
/** Places that are tried for each part, along its width. */
const STEPS = 8
/** Paper left around what is drawn, as a share of the sheet, and around a group of figures, in heights of a figure. */
const MARGIN = 0.01
const AROUND = 2

/** Cuts a straight sheet into an overview and the few enlarged parts that hold its figures. `codes` gives a new code each time. */
export function viewsOf(grey: Grey, codes: () => string): Views {
  const ink = inkOf(grey)
  const whole = drawn(ink)
  const pane = drawingPane(ink, whole)
  const signs = signsOf(ink).filter(({ box }) => contains(pane, box))
  const overview = { ...fitted(whole, 1), code: codes() }
  const zoomOf = (part: Omit<Part, 'code'>) => part.width / (part.box[2] - part.box[0])
  const unread = signs.filter(({ size }) => size * zoomOf(overview) < CLEAR)
  if (unread.length === 0) return { parts: [overview], legible: 1 }
  const small = figureSize(unread)
  const boxes = closest(unread, pane, small)
  const parts = [overview, ...boxes.map((box) => ({ ...fitted(box, Math.min(MOST_ZOOM, (GOOD / small) * 1.3)), code: codes() }))]
  const isRead = ({ box, size }: Sign) => parts.some((part) => contains(part.box, box) && Math.max(size, small) * zoomOf(part) >= READABLE)
  return { parts, legible: signs.filter(isRead).length / signs.length }
}

/** The height of the smallest figures. Commas and accents are always smaller, and some signs are not text. */
function figureSize(signs: readonly Sign[]): number {
  const sizes = signs.map(({ size }) => size).sort((a, b) => a - b)
  const whole = sizes.filter((size) => size > sizes[sizes.length >> 1]! * 0.6)
  return whole[Math.floor(whole.length * 0.1)]!
}

/** The parts that show the most figures, each one as large as that allows. */
function closest(signs: readonly Sign[], whole: Box, small: number): Box[] {
  const [least, most] = [READABLE / small, Math.min(MOST_ZOOM, GOOD / small)]
  let best = { boxes: [] as Box[], score: 0 }
  for (let i = 0; i < SCALES; i++) {
    const zoom = least >= most ? most : least * (most / least) ** (i / (SCALES - 1))
    const { boxes, left } = cover(signs, whole, zoom, AROUND * small)
    const score = (signs.length - left) * (JUST + ((1 - JUST) * (zoom * small - READABLE)) / (GOOD - READABLE))
    if (score > best.score) best = { boxes, score }
  }
  return best.boxes
}

/** Parts at one scale, each one placed where it shows the most signs that no other shows. */
function cover(signs: readonly Sign[], whole: Box, zoom: number, reach: number): { boxes: Box[]; left: number } {
  let left = [...signs]
  const boxes: Box[] = []
  while (left.length > 0 && boxes.length < MOST_PARTS - 1) {
    let best: Sign[] = []
    for (const [columns, rows] of SHAPES) {
      const [wide, high] = [(columns * BLOCK) / zoom - 2 * reach, (rows * BLOCK) / zoom - 2 * reach]
      for (const x of places(whole[0], whole[2], wide)) {
        const within = left.filter(({ box }) => box[0] >= x && box[2] <= x + wide)
        if (within.length <= best.length) continue
        for (const y of places(whole[1], whole[3], high)) {
          const shown = within.filter(({ box }) => box[1] >= y && box[3] <= y + high)
          if (shown.length > best.length) best = shown
        }
      }
    }
    if (best.length === 0) break
    const shown = new Set(best)
    left = left.filter((sign) => !shown.has(sign))
    boxes.push(around(best, whole, reach))
  }
  return { boxes, left: left.length }
}

function places(from: number, to: number, size: number): number[] {
  const last = Math.max(from, to - size)
  const count = Math.ceil(((last - from) / size) * STEPS)
  return Array.from({ length: count + 1 }, (_, i) => (count === 0 ? from : from + ((last - from) * i) / count))
}

function around(signs: readonly Sign[], whole: Box, reach: number): Box {
  const all = united(signs.map(({ box }) => box))
  return [
    Math.floor(Math.max(whole[0], all[0] - reach)), Math.floor(Math.max(whole[1], all[1] - reach)),
    Math.ceil(Math.min(whole[2], all[2] + reach)), Math.ceil(Math.min(whole[3], all[3] + reach)),
  ]
}

/** The largest size that Claude reads without shrinking it, with one row of blocks for the strip of the code. */
function fitted(box: Box, mostZoom: number): Omit<Part, 'code'> {
  const [wide, high] = [box[2] - box[0], box[3] - box[1]]
  const sizeAt = (zoom: number) => ({ width: Math.max(1, Math.round(wide * zoom)), height: Math.max(1, Math.round(high * zoom)) })
  const fits = (zoom: number) => {
    const { width, height } = sizeAt(zoom)
    const whole = height + BLOCK
    return blocksOf(width, whole) <= MOST_BLOCKS && Math.ceil(Math.max(width, whole) / BLOCK) * BLOCK <= LONGEST_SIDE
  }
  let [low, high_] = [0, mostZoom]
  if (fits(high_)) low = high_
  else for (let i = 0; i < 20; i++) {
    const zoom = (low + high_) / 2
    if (fits(zoom)) low = zoom
    else high_ = zoom
  }
  return { box, ...sizeAt(low) }
}

/** What is drawn on, without the empty paper. */
function drawn(ink: Ink): Box {
  const { width, height, dark } = ink
  const [columns, rows] = [new Uint32Array(width), new Uint32Array(height)]
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (dark[y * width + x]) {
    columns[x]!++
    rows[y]!++
  }
  const ends = (counts: Uint32Array): [number, number] => {
    // A few dark pixels in a row are dust.
    const isDrawn = (count: number) => count > 2
    const from = counts.findIndex(isDrawn)
    return from < 0 ? [0, counts.length] : [from, counts.findLastIndex(isDrawn) + 1]
  }
  const [[left, right], [top, bottom]] = [ends(columns), ends(rows)]
  const margin = Math.ceil(MARGIN * Math.max(width, height))
  return [Math.max(0, left - margin), Math.max(0, top - margin), Math.min(width, right + margin), Math.min(height, bottom + margin)]
}

const contains = (box: Box, [left, top, right, bottom]: Box) => left >= box[0] && top >= box[1] && right <= box[2] && bottom <= box[3]

const united = (boxes: readonly Box[]): Box => boxes.reduce(([a, b, c, d], [left, top, right, bottom]) =>
  [Math.min(a, left), Math.min(b, top), Math.max(c, right), Math.max(d, bottom)])
