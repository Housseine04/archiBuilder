import type { Mark, Page } from '../src/draw'
import type { Grey } from '../src/sheets/raster'

/** Draws a page as the scan of a sheet: black and grey on white, in pixels. Each letter is a pattern of its size, because only its place and its height count. */
export function scanOf(page: Page, width: number, paper = 255): Grey & { texts: Array<{ text: string; at: readonly [number, number]; height: number }> } {
  const scale = width / page.width
  const height = Math.round(page.height * scale)
  const data = new Float32Array(width * height).fill(paper)
  const dot = (x: number, y: number, shade: number) => {
    const [i, j] = [Math.round(x), Math.round(y)]
    if (i >= 0 && j >= 0 && i < width && j < height) data[j * width + i] = Math.min(data[j * width + i]!, shade)
  }
  const place = ([x, y]: readonly [number, number]) => [x * scale, height - y * scale] as const
  const stroke = (points: ReadonlyArray<readonly [number, number]>, closed: boolean, shade: number) => {
    const all = (closed ? [...points, points[0]!] : points).map(place)
    all.slice(1).forEach((b, i) => {
      const a = all[i]!
      const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]))
      for (let k = 0; k <= steps; k++) dot(a[0] + ((b[0] - a[0]) * k) / (steps || 1), a[1] + ((b[1] - a[1]) * k) / (steps || 1), shade)
    })
  }
  const texts: Array<{ text: string; at: readonly [number, number]; height: number }> = []
  const shadeOf = (mark: Mark) => (mark.ink === 'furniture' || mark.ink === 'insulation' ? 205 : mark.ink === 'dimension' ? 110 : 20)
  for (const mark of page.marks) {
    if (mark.kind === 'line') stroke(mark.points, mark.closed, shadeOf(mark))
    if (mark.kind === 'area' && mark.ink === 'cut-fill') fill(mark.rings.map((ring) => ring.map(place)), height, (x, y) => dot(x, y, 90))
    if (mark.kind === 'arc') {
      const turns = Array.from({ length: 33 }, (_, i) => ((mark.from + ((mark.to - mark.from) * i) / 32) * Math.PI) / 180)
      stroke(turns.map((angle) => [mark.centre[0] + mark.radius * Math.cos(angle), mark.centre[1] + mark.radius * Math.sin(angle)]), false, shadeOf(mark))
    }
    if (mark.kind === 'text') {
      // Capitals and digits are 0.72 of the size of a text, and each letter with its space is about 0.56 wide.
      const [tall, step] = [mark.size * 0.72, mark.size * 0.56]
      const from = mark.align === 'left' ? 0 : mark.align === 'centre' ? -mark.text.length / 2 : -mark.text.length
      const angle = ((mark.turned ?? 0) * Math.PI) / 180
      const at = (along: number, up: number) => place([mark.at[0] + along * Math.cos(angle) - up * Math.sin(angle), mark.at[1] + along * Math.sin(angle) + up * Math.cos(angle)])
      texts.push({ text: mark.text, at: at((from + mark.text.length / 2) * step, tall / 2), height: tall * scale })
      ;[...mark.text].forEach((letter, n) => {
        if (letter === ' ') return
        const isSmall = letter === ',' || letter === '.'
        for (let u = 0; u < step * 0.72; u += 0.4 / scale) for (let v = 0; v < (isSmall ? tall * 0.2 : tall); v += 0.4 / scale) {
          // The outline of the letter and a bar in its middle.
          const [x, y] = [u / (step * 0.72), v / tall]
          if (isSmall || x < 0.22 || x > 0.78 || y < 0.14 || y > 0.86 || Math.abs(y - 0.5) < 0.07) dot(...at((from + n) * step + u, v), 30)
        }
      })
    }
  }
  return { width, height, data, texts }
}

function fill(rings: ReadonlyArray<ReadonlyArray<readonly [number, number]>>, height: number, dot: (x: number, y: number) => void): void {
  for (let y = 0; y < height; y++) {
    const crossed = rings.flatMap((ring) => ring.flatMap((b, i) => {
      const a = ring.at(i - 1)!
      return a[1] > y !== b[1] > y ? [a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])] : []
    })).sort((a, b) => a - b)
    for (let i = 0; i + 1 < crossed.length; i += 2) for (let x = crossed[i]!; x <= crossed[i + 1]!; x++) dot(x, y)
  }
}
