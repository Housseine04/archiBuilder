import { planDrawing, pageOf, type Mark, type Page } from '../src/draw'
import { PENS } from '../src/draw/pens'
import { sampleVilla } from '../src/samples/villa'
import { fromStraight, inverse, seen } from '../src/sheets/homography'
import type { Grey } from '../src/sheets/raster'
import type { Corners, Size, Spot } from '../src/sheets/types'

/** A table on which a plan of the invented villa is photographed. What is measured on the photo is compared with the plan itself. */

/** The ground floor at 1:50 on an A2 sheet of 594 × 420 mm, so that 5 m are 100 mm. */
export const PAPER: Size = { width: 594, height: 420 }

export function villaPage(): { page: Page; /** From metres of the project to millimetres from the top left corner of the sheet. */ at(x: number, y: number): Spot } {
  const project = sampleVilla()
  const drawing = planDrawing(project, 'ground')
  if ('missing' in drawing) throw new Error(drawing.missing.join(' '))
  const page = pageOf(project, drawing)
  if ('missing' in page) throw new Error(page.missing.join(' '))
  // The page moves every mark of the drawing by the same distance.
  const [before, after] = [drawing.marks, page.marks].map((marks) => marks.find((mark) => mark.kind === 'line' && mark.ink === 'cut')) as Array<Extract<Mark, { kind: 'line' }>>
  const shift = [after!.points[0]![0] - before!.points[0]![0], after!.points[0]![1] - before!.points[0]![1]] as const
  return { page, at: (x, y) => [drawing.origin[0] + shift[0] + x * 20, PAPER.height - (drawing.origin[1] + shift[1] + y * 20)] }
}

/** The page in pencil: thin grey lines on white paper. Texts are written with straight strokes. */
export function inked({ marks }: Page, perMillimetre: number): Grey {
  const size = { width: Math.round(PAPER.width * perMillimetre), height: Math.round(PAPER.height * perMillimetre) }
  const data = new Float32Array(size.width * size.height).fill(244)
  const place = ([x, y]: Spot): Spot => [x * perMillimetre, (PAPER.height - y) * perMillimetre]
  const stroke = (from: Spot, to: Spot, width: number, tone: number) => strokeOf({ ...size, data }, place(from), place(to), width * perMillimetre, tone)
  for (const mark of marks) {
    if (mark.kind === 'line') {
      const { width } = PENS[mark.ink]
      const points = mark.closed ? [...mark.points, mark.points[0]!] : mark.points
      points.slice(1).forEach((to, i) => stroke(points[i]!, to, Math.max(0.2, width), width > 0.3 ? 50 : 115))
    } else if (mark.kind === 'text') {
      const turn = ((mark.turned ?? 0) * Math.PI) / 180
      const long = mark.text.length * mark.size * 0.6
      const start = mark.align === 'left' ? 0 : mark.align === 'centre' ? -long / 2 : -long
      const on = (x: number, y: number): Spot => [mark.at[0] + x * Math.cos(turn) - y * Math.sin(turn), mark.at[1] + x * Math.sin(turn) + y * Math.cos(turn)]
      const [w, h] = [mark.size * 0.4, mark.size * 0.72]
      ;[...mark.text].forEach((letter, i) => {
        const x = start + i * mark.size * 0.6
        // An invented alphabet: each letter has some of the seven strokes of an eight.
        const strokes = [[0, 0, w, 0], [0, h / 2, w, h / 2], [0, h, w, h], [0, 0, 0, h / 2], [w, 0, w, h / 2], [0, h / 2, 0, h], [w, h / 2, w, h]] as const
        if (letter !== ' ') strokes.forEach(([ax, ay, bx, by], bit) => { if ((letter.charCodeAt(0) * 37) >> bit & 1) stroke(on(x + ax, ay), on(x + bx, by), 0.25, 70) })
      })
    }
  }
  return { ...size, data }
}

/** A line with soft edges. */
function strokeOf({ width, height, data }: Grey, [ax, ay]: Spot, [bx, by]: Spot, wide: number, tone: number) {
  const long = Math.hypot(bx - ax, by - ay) || 1e-9
  const [dx, dy] = [(bx - ax) / long, (by - ay) / long]
  const edge = wide / 2 + 1
  const steep = Math.abs(dy) > Math.abs(dx)
  const [from, to] = steep ? [Math.min(ay, by), Math.max(ay, by)] : [Math.min(ax, bx), Math.max(ax, bx)]
  const reach = Math.ceil(edge * Math.SQRT2) + 1
  for (let i = Math.max(0, Math.floor(from - edge)); i <= Math.min((steep ? height : width) - 1, to + edge); i++) {
    const middle = steep ? ax + ((i - ay) * dx) / dy : ay + ((i - ax) * dy) / dx
    for (let j = Math.max(0, Math.floor(middle - reach)); j <= Math.min((steep ? width : height) - 1, middle + reach); j++) {
      const [x, y] = steep ? [j, i] : [i, j]
      const along = (x - ax) * dx + (y - ay) * dy
      const away = Math.hypot((x - ax) * dy - (y - ay) * dx, Math.max(0, -along, along - long))
      const cover = Math.min(1, Math.max(0, wide / 2 + 0.5 - away))
      const at = y * width + x
      data[at] = Math.min(data[at]!, 244 + (tone - 244) * cover)
    }
  }
}

/** How the camera is held over the sheet. Angles in degrees, distances in parts of the size of the photo. */
export interface Hold {
  photo: Size
  /** Leaning forwards, leaning to the side, and turned around the sheet. */
  tilt?: number
  lean?: number
  turn?: number
  /** Part of the photo that the sheet fills. */
  fills?: number
  off?: Spot
  /** Focal length, as a part of the diagonal of the photo. */
  lens?: number
  paper?: Size
}

/** Where the corners of the sheet are seen. */
export function cornersFrom({ photo, tilt = 0, lean = 0, turn = 0, fills = 0.82, off = [0, 0], lens = 0.62, paper = PAPER }: Hold): Corners {
  const [a, b, c] = [tilt, lean, turn].map((angle) => (angle * Math.PI) / 180) as [number, number, number]
  const focal = lens * Math.hypot(photo.width, photo.height)
  const far = (focal * paper.width) / (photo.width * fills)
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([sx, sy]): Spot => {
    const [x, y] = [(sx * paper.width) / 2, (sy * paper.height) / 2]
    const [x1, y1] = [x * Math.cos(c) - y * Math.sin(c), x * Math.sin(c) + y * Math.cos(c)]
    const [y2, z2] = [y1 * Math.cos(a), y1 * Math.sin(a)]
    const [x3, z3] = [x1 * Math.cos(b) + z2 * Math.sin(b), -x1 * Math.sin(b) + z2 * Math.cos(b)]
    return [photo.width * (0.5 + off[0]) + (focal * x3) / (far + z3), photo.height * (0.5 + off[1]) + (focal * y2) / (far + z3)]
  }) as unknown as Corners
}

export interface Conditions {
  hold: Hold
  table?: 'wood' | 'grey' | 'white'
  /** The shadow of a hand, and light that comes from one side. */
  shadow?: boolean
  /** In pixels. */
  blur?: number
  /** Grain: how far the tones move, out of 255. */
  grain?: number
}

const TABLES = { wood: 112, grey: 150, white: 214 }

/** The photo: the sheet on its table, its light, the lens, the grain, then what a JPEG loses. */
export function photographed(sheet: Grey, { hold, table = 'wood', shadow = true, blur = 0.7, grain = 4 }: Conditions): Grey {
  const { photo: { width, height } } = hold
  const toSheet = inverse(fromStraight(cornersFrom(hold), sheet.width, sheet.height))
  const data = new Float32Array(width * height)
  const noise = random(7)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [u, v] = seen(toSheet, [x + 0.5, y + 0.5]).map((at) => at - 0.5) as [number, number]
      const isOn = u >= 0 && v >= 0 && u < sheet.width - 1 && v < sheet.height - 1
      // The sheet throws a thin shadow on the table.
      const isUnder = !isOn && u > 0 && v > 0 && u < sheet.width * 1.006 && v < sheet.height * 1.008
      const tone = isOn ? between(sheet, u, v) : (TABLES[table] + (table === 'wood' ? grainOfWood(x / width, y / height) : 3 * Math.sin(x / 9) * Math.sin(y / 7))) * (isUnder ? 0.72 : 1)
      data[y * width + x] = tone * (shadow ? lightAt(x / width, y / height) : 0.95)
    }
  }
  const soft = blurred({ width, height, data }, blur)
  for (let i = 0; i < soft.data.length; i++) soft.data[i]! += grain * (noise() + noise() + noise() - 1.5) * 1.6
  return compressed(soft)
}

const grainOfWood = (x: number, y: number) => 16 * Math.sin(40 * y + 5 * Math.sin(7 * x)) + 9 * Math.sin(190 * y + 9 * Math.sin(3 * x)) + (Math.floor(y * 4) % 2 ? 8 : 0)

/** Darker towards one side, with the soft shadow of a hand over a corner. */
function lightAt(x: number, y: number): number {
  const away = Math.hypot(x - 0.95, (y - 0.85) * 0.8)
  const hand = 1 - 0.38 / (1 + Math.exp((away - 0.33) * 45))
  return (1.02 - 0.3 * x - 0.14 * y) * hand
}

function between({ width, data }: Grey, x: number, y: number): number {
  const [left, top] = [Math.floor(x), Math.floor(y)]
  const [u, v, at] = [x - left, y - top, top * width + left]
  return (data[at]! * (1 - u) + data[at + 1]! * u) * (1 - v) + (data[at + width]! * (1 - u) + data[at + width + 1]! * u) * v
}

export function blurred({ width, height, data }: Grey, spread: number): Grey {
  if (spread === 0) return { width, height, data }
  const reach = Math.ceil(spread * 3)
  const weights = Array.from({ length: 2 * reach + 1 }, (_, i) => Math.exp(-((i - reach) ** 2) / (2 * spread ** 2)))
  const total = weights.reduce((a, b) => a + b)
  const along = (from: Float32Array, step: number, of: (i: number) => number, count: number) => {
    const out = new Float32Array(from.length)
    for (let i = 0; i < from.length; i++) {
      const place = of(i)
      for (let by = -reach; by <= reach; by++) out[i]! += from[i + (Math.min(count - 1, Math.max(0, place + by)) - place) * step]! * weights[by + reach]!
      out[i]! /= total
    }
    return out
  }
  return { width, height, data: along(along(data, 1, (i) => i % width, width), width, (i) => Math.floor(i / width), height) }
}

/** What the squares of 8 pixels of a JPEG of good quality keep. */
function compressed({ width, height, data }: Grey): Grey {
  const wave = Array.from({ length: 64 }, (_, i) => Math.cos((((i % 8) * 2 + 1) * Math.floor(i / 8) * Math.PI) / 16) * (i < 8 ? Math.SQRT1_2 : 1) / 2)
  const block = new Float32Array(64)
  const pass = (from: Float32Array, isBack: boolean) => {
    const out = new Float32Array(64)
    for (let row = 0; row < 8; row++) for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) out[i * 8 + row]! += from[row * 8 + j]! * (isBack ? wave[j * 8 + i]! : wave[i * 8 + j]!)
    return out
  }
  for (let top = 0; top + 8 <= height; top += 8) {
    for (let left = 0; left + 8 <= width; left += 8) {
      for (let i = 0; i < 64; i++) block[i] = data[(top + (i >> 3)) * width + left + (i & 7)]!
      const waves = pass(pass(block, false), false)
      for (let i = 0; i < 64; i++) {
        const step = 3 + 1.1 * ((i >> 3) + (i & 7))
        waves[i] = Math.round(waves[i]! / step) * step
      }
      const back = pass(pass(waves, true), true)
      for (let i = 0; i < 64; i++) data[(top + (i >> 3)) * width + left + (i & 7)] = Math.min(255, Math.max(0, back[i]!))
    }
  }
  return { width, height, data }
}

/** The same numbers each time. */
function random(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 48271) % 2147483647
    return state / 2147483647
  }
}
