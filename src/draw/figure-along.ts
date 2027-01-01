import type { Look } from './look'
import { boxOf, words } from './paper'
import type { Ground } from './place'
import { textWidth } from './text'
import type { Ink, Mark, Spot } from './types'

/** Where a figure stands along its line, as parts of its length. */
const PLACES = [0.5, 0.35, 0.65, 0.2, 0.8]
/** From the line to the figure, in millimetres of paper. */
const OFF = 0.8
/** Height of a figure, as a part of its size. */
const FIGURE = 0.72

/** A short text along a line, where it covers the least. Empty when the line is shorter. */
export function figureAlong([from, to]: readonly [Spot, Spot], text: string, ink: Ink, ground: Ground, { font, size: { label: size } }: Look): Mark[] {
  // Read from left to right, or upwards.
  const isForwards = Math.abs(from[0] - to[0]) > 1e-6 ? from[0] < to[0] : from[1] < to[1]
  const [[ax, ay], [bx, by]] = isForwards ? [from, to] : [to, from]
  const length = Math.hypot(bx - ax, by - ay)
  if (length < textWidth(text, size, { font })) return []
  const [dx, dy] = [(bx - ax) / length, (by - ay) / length]
  const turned = (Math.atan2(dy, dx) * 180) / Math.PI
  const labels = [OFF, -OFF - size * FIGURE].flatMap((aside) => PLACES.map((along) =>
    words(ink, [ax + dx * length * along - dy * aside, ay + dy * length * along + dx * aside], text, size, { turned, font })))
  const cost = (label: Mark) => ground.under(boxOf([label]))
  return [labels.reduce((best, label) => (cost(label) < cost(best) ? label : best))]
}
