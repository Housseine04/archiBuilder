import type { Font } from './look'
import { textWidth } from './text'
import type { Drawing, Ink, Mark, Spot } from './types'

export interface Box {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

type Text = Extract<Mark, { kind: 'text' }>
export type Line = Extract<Mark, { kind: 'line' }>

export const line = (ink: Ink, points: Spot[], closed = false): Line => ({ kind: 'line', ink, points, closed })

export const words = (ink: Ink, at: Spot, text: string, size: number, more: Partial<Pick<Text, 'align' | 'turned' | 'strong' | 'font'>> = {}): Text =>
  ({ kind: 'text', ink, at, text, size, align: 'centre', ...more })

/** Parts of the letter size above and below the line on which a text stands. */
const ABOVE = 0.72
const BELOW = { sans: 0.21, serif: 0.26, narrow: 0.21, hand: 0.42 }
/** Degrees between the points that stand for an arc. */
const ARC_STEP = 7.5

/** How far the letters go under the line that they stand on. */
export const belowOf = (size: number, font: Font | undefined) => BELOW[font ?? 'sans'] * size

/** The corners of the place that a text takes. */
function textCorners({ at: [x, y], text, size, align, turned = 0, strong, font }: Text): Spot[] {
  const width = textWidth(text, size, { strong, font })
  const below = belowOf(size, font)
  const left = align === 'left' ? 0 : align === 'right' ? -width : -width / 2
  const [cos, sin] = [Math.cos((turned * Math.PI) / 180), Math.sin((turned * Math.PI) / 180)]
  const corner = (u: number, v: number): Spot => [x + u * cos - v * sin, y + u * sin + v * cos]
  return [corner(left, -below), corner(left + width, -below), corner(left + width, ABOVE * size), corner(left, ABOVE * size)]
}

/** The points that stand for a mark, ring by ring. */
export function ringsOf(mark: Mark): { points: Spot[]; closed: boolean }[] {
  switch (mark.kind) {
    case 'line': return [mark]
    case 'area': return mark.rings.map((points) => ({ points, closed: true }))
    case 'text': return [{ points: textCorners(mark), closed: true }]
    case 'arc': {
      const { centre: [x, y], radius, from, to } = mark
      const steps = Math.max(1, Math.ceil(Math.abs(to - from) / ARC_STEP))
      return [{
        closed: false,
        points: Array.from({ length: steps + 1 }, (_, i): Spot => {
          const angle = ((from + ((to - from) * i) / steps) * Math.PI) / 180
          return [x + radius * Math.cos(angle), y + radius * Math.sin(angle)]
        }),
      }]
    }
  }
}

export function boxOf(marks: readonly Mark[]): Box {
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  for (const mark of marks) {
    for (const { points } of ringsOf(mark)) {
      for (const [x, y] of points) {
        box.minX = Math.min(box.minX, x)
        box.minY = Math.min(box.minY, y)
        box.maxX = Math.max(box.maxX, x)
        box.maxY = Math.max(box.maxY, y)
      }
    }
  }
  return box
}

export const grown = ({ minX, minY, maxX, maxY }: Box, by: number): Box => ({ minX: minX - by, minY: minY - by, maxX: maxX + by, maxY: maxY + by })

export function moved(marks: readonly Mark[], [dx, dy]: Spot): Mark[] {
  const move = ([x, y]: Spot): Spot => [x + dx, y + dy]
  return marks.map((mark) => {
    switch (mark.kind) {
      case 'line': return { ...mark, points: mark.points.map(move) }
      case 'area': return { ...mark, rings: mark.rings.map((ring) => ring.map(move)) }
      case 'arc': return { ...mark, centre: move(mark.centre) }
      case 'text': return { ...mark, at: move(mark.at) }
    }
  })
}

/** Turns marks placed around the origin of the project into a drawing measured from its bottom left corner. */
export function drawingOf(head: Pick<Drawing, 'id' | 'title' | 'scale' | 'notes' | 'printed'>, marks: Mark[]): Drawing {
  const box = marks.length > 0 ? boxOf(marks) : { minX: 0, minY: 0, maxX: 0, maxY: 0 }
  const origin: Spot = [-box.minX, -box.minY]
  return { ...head, width: box.maxX - box.minX, height: box.maxY - box.minY, marks: moved(marks, origin), origin }
}
