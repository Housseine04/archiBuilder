import { distance } from '../../../core/french'
import type { Point } from '../../../core/types'
import { minus, times } from '../../../core/vectors'
import type { Arrow, Shapes, Size } from './types'

/** Puts metres on the screen: y goes up in a building, and down in a picture. */
export interface Frame {
  /** Pixels for a metre. */
  scale: number
  on(point: Point): Point
}

/** Shows at least `wide` by `tall` metres around a place, as large as the picture allows. */
export function frameAround([x, y]: Point, [wide, tall]: readonly [number, number], { width, height }: Size, left = 0): Frame {
  const scale = Math.min((width - left) / wide, height / tall)
  return { scale, on: ([px, py]) => [left + (width - left) / 2 + (px - x) * scale, height / 2 - (py - y) * scale] }
}

const text = (value: number) => String(Math.round(value * 10) / 10)

export const pathOf = (points: readonly Point[], isClosed: boolean) =>
  (points.length < 2 ? '' : `M${points.map(([x, y]) => `${text(x)} ${text(y)}`).join('L')}${isClosed ? 'Z' : ''}`)

const ringsOf = (rings: readonly Point[][], { on }: Frame, isClosed = true) => rings.map((ring) => pathOf(ring.map(on), isClosed)).join('')

/** What stays, what goes, and where it goes. Without an answer, `asked` is what the question is about. */
export function compared(before: Shapes, after: Shapes | null, asked: ReadonlySet<string>, frame: Frame) {
  const parts = { still: '', gaps: '', lines: '', asked: '', was: '', now: '', newLines: '' }
  const isMoved = (id: string) => after !== null && JSON.stringify(before.get(id)) !== JSON.stringify(after.get(id))
  for (const [id, { solid, gaps, lines }] of after ?? before) {
    if (isMoved(id)) {
      parts.now += ringsOf(solid, frame)
      parts.gaps += ringsOf(gaps, frame)
      parts.newLines += ringsOf(gaps, frame) + ringsOf(lines, frame, false)
    } else {
      parts.still += ringsOf(solid, frame)
      parts.gaps += ringsOf(gaps, frame)
      if (after === null && asked.has(id)) parts.asked += ringsOf([...solid, ...gaps], frame) + ringsOf(lines, frame, false)
      else parts.lines += ringsOf(lines, frame, false)
    }
  }
  for (const [id, { solid, gaps, lines, holder }] of before) {
    if (isMoved(id) && !(holder !== undefined && isMoved(holder))) parts.was += ringsOf([...solid, ...gaps], frame) + ringsOf(lines, frame, false)
  }
  return parts
}

/** What goes, and how far, beside its figure. */
export const arrowsOf = (was: readonly number[], is: readonly number[], spot: (place: number) => Point): Arrow[] =>
  was.flatMap((place, i) => {
    const by = is[i]! - place
    if (Math.abs(by) < 5e-4) return []
    const [from, to] = [spot(place), spot(place + Math.sign(by))]
    return [{ at: from, towards: times(minus(to, from), 1 / Math.hypot(...minus(to, from))), text: distance(by) }]
  })
