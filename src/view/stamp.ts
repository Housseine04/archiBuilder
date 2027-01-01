import { FONT, INK, PAPER } from './constants'

/** A line of text in the bottom right corner of an image, laid on its rows while it is written. */
export interface Stamp {
  /** Place of its top left corner in the image, and its size, in pixels. */
  x: number
  y: number
  width: number
  height: number
  /** Red, green, blue and how much of them covers the image. */
  pixels: Uint8ClampedArray
}

/** Sizes as parts of the smaller side of the image, so that it can be read on a screen as on a sheet. Never smaller than `least` pixels. */
const TEXT = { size: 0.0135, least: 11, room: 0.6, line: 1.35, paper: 0.86 }

export function stampOf(text: string, width: number, height: number): Stamp {
  const size = Math.round(Math.max(TEXT.least, Math.min(width, height) * TEXT.size))
  const [room, line] = [Math.round(size * TEXT.room), Math.round(size * TEXT.line)]
  const canvas = document.createElement('canvas')
  const pen = canvas.getContext('2d', { willReadFrequently: true })!
  const font = `400 ${size}px ${FONT}`
  pen.font = font
  const lines = broken(text, width - 2 * room, (part) => pen.measureText(part).width)
  canvas.width = Math.min(width, Math.ceil(Math.max(...lines.map((part) => pen.measureText(part).width))) + 2 * room)
  canvas.height = Math.min(height, lines.length * line + room)
  pen.fillStyle = PAPER
  pen.globalAlpha = TEXT.paper
  pen.fillRect(0, 0, canvas.width, canvas.height)
  pen.globalAlpha = 1
  pen.fillStyle = INK
  pen.font = font
  pen.textBaseline = 'middle'
  lines.forEach((part, i) => pen.fillText(part, room, room / 2 + line * (i + 0.5)))
  return { x: width - canvas.width, y: height - canvas.height, width: canvas.width, height: canvas.height, pixels: pen.getImageData(0, 0, canvas.width, canvas.height).data }
}

/** Cut between words, so that no line is wider than `most`. */
export function broken(text: string, most: number, measure: (part: string) => number): string[] {
  const lines: string[] = []
  for (const word of text.split(' ')) {
    const longer = `${lines.at(-1)} ${word}`
    if (lines.length > 0 && measure(longer) <= most) lines[lines.length - 1] = longer
    else lines.push(word)
  }
  return lines
}

/** Lays the part of a stamp that falls on these rows of an image. `top` is the place of the first of them. */
export function lay({ x, y, width, height, pixels }: Stamp, rows: Uint8Array, across: number, top: number): void {
  const count = rows.length / 4 / across
  for (let row = Math.max(0, y - top); row < Math.min(count, y + height - top); row++) {
    for (let column = 0; column < width; column++) {
      const [from, to] = [((row + top - y) * width + column) * 4, (row * across + x + column) * 4]
      const cover = pixels[from + 3]! / 255
      for (let c = 0; c < 3; c++) rows[to + c] = Math.round(rows[to + c]! + (pixels[from + c]! - rows[to + c]!) * cover)
    }
  }
}
