import type { Look } from './look'
import { boxOf, line, words } from './paper'
import { WEIGHT, type Ground } from './place'
import { textWidth } from './text'
import type { Ink, Mark, Spot } from './types'

/** Where a figure stands along its line, as parts of its length. */
const PLACES = [0.5, 0.35, 0.65, 0.2, 0.8]
/** From the line to the figure, in millimetres of paper. */
const OFF = 0.8
/** From the end of the line to a figure that is written there. */
const INSIDE = 1.2
/** Height of a figure, as a part of its size. */
const FIGURE = 0.72

/** A short text along a line, where it covers the least, or where the line begins. Empty when the line is shorter. */
export function figureAlong(ends: readonly [Spot, Spot], text: string, ink: Ink, ground: Ground, look: Look, isAtStart = false): Mark[] {
  const found = alongLine(ends, text, look)
  if (!found) return []
  const { length, wide, size, isForwards, at, turned } = found
  const start = Math.min(0.5, (INSIDE + wide / 2) / length)
  const places = isAtStart ? [isForwards ? start : 1 - start] : PLACES
  const labels = [OFF, -OFF - size * FIGURE].flatMap((aside) => places.map((along) => words(ink, at(length * along, aside), text, size, { turned, font: look.font })))
  return [leastOn(ground, labels)]
}

/** A dashed line with a text, which stands beside it, or in a gap of it when something is drawn on both of its sides. */
export function namedLine(ends: readonly [Spot, Spot], text: string, inks: { line: Ink; text: Ink }, ground: Ground, look: Look): Mark[] {
  const beside = figureAlong(ends, text, inks.text, ground, look)
  const found = alongLine(ends, text, look)
  if (!found || beside.every((label) => ground.under(boxOf([label])) < WEIGHT.wall)) return [line(inks.line, [...ends]), ...beside]
  const { length, wide, size, at, turned } = found
  const gap = wide / 2 + OFF
  const places = PLACES.filter((along) => length * along > gap && length * (1 - along) > gap)
  if (places.length === 0) return [line(inks.line, [...ends]), ...beside]
  const labelAt = (along: number) => words(inks.text, at(length * along, (-size * FIGURE) / 2), text, size, { turned, font: look.font })
  const along = places.reduce((best, one) => (ground.under(boxOf([labelAt(one)])) < ground.under(boxOf([labelAt(best)])) ? one : best))
  return [
    line(inks.line, [at(0, 0), at(length * along - gap, 0)]), line(inks.line, [at(length * along + gap, 0), at(length, 0)]), labelAt(along),
  ]
}

const leastOn = (ground: Ground, labels: readonly Mark[]) =>
  labels.reduce((best, label) => (ground.under(boxOf([label])) < ground.under(boxOf([best])) ? label : best))

/** How a text reads along a line, from left to right or upwards. Undefined when the line is shorter than the text. */
function alongLine([from, to]: readonly [Spot, Spot], text: string, { font, size: { label: size } }: Look) {
  const isForwards = Math.abs(from[0] - to[0]) > 1e-6 ? from[0] < to[0] : from[1] < to[1]
  const [[ax, ay], [bx, by]] = isForwards ? [from, to] : [to, from]
  const length = Math.hypot(bx - ax, by - ay)
  const wide = textWidth(text, size, { font })
  if (length < wide) return undefined
  const [dx, dy] = [(bx - ax) / length, (by - ay) / length]
  return {
    length, wide, size, isForwards, turned: (Math.atan2(dy, dx) * 180) / Math.PI,
    at: (along: number, aside: number): Spot => [ax + dx * along - dy * aside, ay + dy * along + dx * aside],
  }
}
