import type { Drawing, Ink, Mark } from '../src/draw'
import { ringsOf } from '../src/draw/paper'
import type { Dot } from './draw-reading'

/** What covers the texts of a drawing. */

/** Length of the slanted tick of a dimension: 1.1 mm wide and high on both sides of the line, in millimetres of paper. */
const TICK = Math.hypot(1.1, 1.1) / 0.75

/** Texts that overlap, texts that a cut wall crosses, and figures that the strokes of their own chain cross. `texts` is the factor of the style on its letters. */
export function collisions({ marks }: Pick<Drawing, 'marks'>, texts = 1): string[] {
  const written = marks.flatMap((mark) => (mark.kind === 'text' ? [{ text: mark.text, corners: inner(mark) }] : []))
  const sidesOf = (...inks: Ink[]) => marks.flatMap((mark) => (mark.kind === 'line' && inks.includes(mark.ink)
    ? mark.points.map((from, i) => [from, mark.points[(i + 1) % mark.points.length]!]).slice(0, mark.closed ? undefined : -1) : []))
  const cut = sidesOf('cut')
  const ticks = sidesOf('edge').filter(([a, b]) => Math.abs(Math.hypot(b![0] - a![0], b![1] - a![1]) - TICK * texts) < 0.01)
  return written.flatMap(({ text, corners }, i) => [
    ...written.slice(i + 1).filter((other) => overlap(corners, other.corners)).map((other) => `${text} / ${other.text}`),
    ...cut.filter((side) => overlap(corners, side)).map(() => `${text} / wall`),
    ...ticks.filter((side) => overlap(corners, side)).map(() => `${text} / tick`),
  ])
}

/** Figures of dimensions that lie on a line of the building, such as the edge of a parapet. The strokes at the ends of a chain are not lines of the building. */
export function crossedFigures({ marks }: Pick<Drawing, 'marks'>): string[] {
  const lines = marks.flatMap((mark) => (mark.kind === 'line' && (mark.ink === 'edge' || mark.ink === 'cut')
    ? mark.points.map((from, i) => [from, mark.points[(i + 1) % mark.points.length]!] as const).slice(0, mark.closed ? undefined : -1) : []))
    .filter(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]) > TICK + 0.01)
  return marks.flatMap((mark) => (mark.kind === 'text' && mark.ink === 'dimension' && /^[\d,]+$/.test(mark.text) && lines.some((line) => overlap(inner(mark), line)) ? [mark.text] : []))
}

/** The four corners of a text, a tenth of a millimetre inside. */
function inner(mark: Extract<Mark, { kind: 'text' }>): Dot[] {
  const { points } = ringsOf(mark)[0]!
  const [x, y] = [0, 1].map((axis) => points.reduce((total, point) => total + point[axis]!, 0) / points.length) as [number, number]
  return points.map((point): Dot => {
    const distance = Math.hypot(point[0] - x, point[1] - y)
    return [x + ((point[0] - x) * (distance - 0.1)) / distance, y + ((point[1] - y) * (distance - 0.1)) / distance]
  })
}

/** Two convex shapes are apart when a line along one of their sides separates them. */
function overlap(a: readonly Dot[], b: readonly Dot[]): boolean {
  const sides = [a, b].flatMap((shape) => shape.map((from, i): Dot => {
    const to = shape[(i + 1) % shape.length]!
    return [from[1] - to[1], to[0] - from[0]]
  }))
  return sides.every(([nx, ny]) => {
    const [p, q] = [a, b].map((shape) => shape.map(([x, y]) => x * nx + y * ny)) as [number[], number[]]
    return Math.min(...p) < Math.max(...q) && Math.min(...q) < Math.max(...p)
  })
}
