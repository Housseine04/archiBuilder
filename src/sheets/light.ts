import type { Part, Size } from './types'

/**
 * Evens out the light of a photographed sheet: the paper becomes white everywhere, also under a shadow, and thin pencil lines become darker.
 * The tone of the bare paper is taken cell by cell on a small picture, then every pixel is compared with the paper around it.
 */
export interface Light {
  across: number
  down: number
  /** Red, green and blue of the paper in each cell. */
  paper: Float32Array
}

/** Cells along the longest side, and the part of the pixels of a cell that are darker than its paper. */
const CELLS = 72
const PAPER = 0.8
/** Dark shapes up to twice this many cells wide are drawn on the paper, and are not its tone. */
const REACH = 3
/** Compared with the paper: what is as light as `white` is paper, and `black` is as dark as ink gets. Between them, thin lines are made darker. */
const TONE = { black: 0.12, white: 0.95, darker: 2 }

/** From a small picture of the straightened sheet: red, green, blue and opacity. */
export function lightOf(pixels: Uint8ClampedArray, { width, height }: Size): Light {
  const cell = Math.max(width, height) / CELLS
  const [across, down] = [Math.max(1, Math.round(width / cell)), Math.max(1, Math.round(height / cell))]
  let paper: Float32Array = new Float32Array(across * down * 3)
  const counts = new Uint32Array(256)
  for (let row = 0; row < down; row++) {
    for (let column = 0; column < across; column++) {
      const [left, right] = [Math.floor((column * width) / across), Math.floor(((column + 1) * width) / across)]
      const [top, bottom] = [Math.floor((row * height) / down), Math.floor(((row + 1) * height) / down)]
      for (let colour = 0; colour < 3; colour++) {
        counts.fill(0)
        for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) counts[pixels[(y * width + x) * 4 + colour]!]!++
        let darker = (right - left) * (bottom - top) * PAPER
        let tone = 0
        while (tone < 255 && darker >= counts[tone]!) darker -= counts[tone++]!
        paper[(row * across + column) * 3 + colour] = Math.max(1, tone)
      }
    }
  }
  const around = (from: Float32Array, reach: number, start: number, mix: (a: number, b: number) => number, end: (sum: number, count: number) => number) => {
    const out = new Float32Array(from.length)
    for (let row = 0; row < down; row++) {
      for (let column = 0; column < across; column++) {
        for (let colour = 0; colour < 3; colour++) {
          let [value, count] = [start, 0]
          for (let y = Math.max(0, row - reach); y <= Math.min(down - 1, row + reach); y++) {
            for (let x = Math.max(0, column - reach); x <= Math.min(across - 1, column + reach); x++) {
              value = mix(value, from[(y * across + x) * 3 + colour]!)
              count++
            }
          }
          out[(row * across + column) * 3 + colour] = end(value, count)
        }
      }
    }
    return out
  }
  paper = around(paper, REACH, 0, Math.max, (value) => value)
  paper = around(paper, REACH, 255, Math.min, (value) => value)
  paper = around(paper, 1, 0, (a, b) => a + b, (sum, count) => sum / count)
  return { across, down, paper }
}

const CURVE = Uint8ClampedArray.from({ length: 1024 }, (_, i) => {
  const tone = Math.min(1, Math.max(0, (i / 1000 - TONE.black) / (TONE.white - TONE.black)))
  return 255 * tone ** TONE.darker
})

/** Changes the pixels of a part of the whole straight picture. */
export function even(pixels: Uint8ClampedArray, part: Part, whole: Size, { across, down, paper }: Light): void {
  const { left, top, width, height } = part
  for (let y = 0; y < height; y++) {
    const v = Math.min(down - 1, Math.max(0, ((top + y + 0.5) / whole.height) * down - 0.5))
    const row = Math.floor(v)
    const [upper, lower, low] = [row * across * 3, Math.min(down - 1, row + 1) * across * 3, v - row]
    for (let x = 0; x < width; x++) {
      const u = Math.min(across - 1, Math.max(0, ((left + x + 0.5) / whole.width) * across - 0.5))
      const column = Math.floor(u)
      const [near, far, side] = [column * 3, Math.min(across - 1, column + 1) * 3, u - column]
      const at = (y * width + x) * 4
      for (let colour = 0; colour < 3; colour++) {
        const light = (paper[upper + near + colour]! * (1 - side) + paper[upper + far + colour]! * side) * (1 - low)
          + (paper[lower + near + colour]! * (1 - side) + paper[lower + far + colour]! * side) * low
        pixels[at + colour] = CURVE[Math.min(1023, Math.round((pixels[at + colour]! / light) * 1000))]!
      }
    }
  }
}
