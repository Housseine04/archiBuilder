import type { Point } from '../../core/types'
import type { Box } from '../../plan/polygon'
import { EDGE, SCALE } from './constants'

export type Spot = readonly [x: number, y: number]

/** What is on the screen: the origin of the plan, in pixels from the top left corner, and the pixels for one metre. */
export interface View {
  x: number
  y: number
  scale: number
}

export interface Size {
  width: number
  height: number
}

/** On a plan, y goes up. On a screen, it goes down. */
export const toScreen = ({ x, y, scale }: View, [px, py]: Point): Spot => [x + px * scale, y - py * scale]
export const toPlan = ({ x, y, scale }: View, [sx, sy]: Spot): Point => [(sx - x) / scale, (y - sy) / scale]

const within = (scale: number) => Math.min(SCALE.close, Math.max(SCALE.far, scale))

/** Larger or smaller, and what is under `at` stays there. */
export function around({ x, y, scale }: View, [ax, ay]: Spot, factor: number): View {
  const next = within(scale * factor)
  return { scale: next, x: ax - ((ax - x) * next) / scale, y: ay - ((ay - y) * next) / scale }
}

/** What was under `from` comes under `to`, that many times larger. */
export function carried(view: View, from: Spot, to: Spot, factor: number): View {
  const next = around(view, from, factor)
  return { ...next, x: next.x + to[0] - from[0], y: next.y + to[1] - from[1] }
}

/** The whole of a part of the plan, in the middle. */
export function whole({ minX, minY, maxX, maxY }: Box, { width, height }: Size): View {
  const edge = Math.min(EDGE, width / 10, height / 10)
  const scale = within(Math.min((width - 2 * edge) / Math.max(maxX - minX, 0.01), (height - 2 * edge) / Math.max(maxY - minY, 0.01)))
  return { scale, x: width / 2 - ((minX + maxX) / 2) * scale, y: height / 2 + ((minY + maxY) / 2) * scale }
}

/** Another size of the window keeps what was in its middle. */
export const recentred = (view: View, before: Size, after: Size): View =>
  ({ ...view, x: view.x + (after.width - before.width) / 2, y: view.y + (after.height - before.height) / 2 })

/** At least a part of the plan stays in sight. */
export function kept(view: View, { minX, minY, maxX, maxY }: Box, { width, height }: Size): View {
  const least = Math.min(EDGE, width / 4, height / 4)
  const [left, top] = toScreen(view, [minX, maxY])
  const [right, bottom] = toScreen(view, [maxX, minY])
  const push = (low: number, high: number, space: number) => Math.max(0, least - high) + Math.min(0, space - least - low)
  return { ...view, x: view.x + push(left, right, width), y: view.y + push(top, bottom, height) }
}

/** Lengths that a scale bar can have, in metres. */
const BARS = [0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100]

/** The longest round length that is not wider than some pixels. */
export const barOf = (scale: number, widest: number): number => BARS.findLast((length) => length * scale <= widest) ?? BARS[0]!
