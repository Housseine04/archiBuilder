import type { CroquisNote } from '../../core/types'
import type { Spot } from '../../draw/types'

/** A line of the Pencil in millimetres of the croquis, with its pressure between 0 and 1. */
export type Stroke = ReadonlyArray<readonly [x: number, y: number, pressure: number]>

/** Places nearer than this say nothing more, in millimetres. */
const APART = 0.25

/** The line with one more place, or the same one when the Pencil hardly moved. */
export function longer(stroke: Stroke, place: Stroke[number]): Stroke {
  const last = stroke.at(-1)
  return last && Math.hypot(place[0] - last[0], place[1] - last[1]) < APART ? stroke : [...stroke, place]
}

/** What was written, kept from its middle. `from` is the place that the note is about. */
export function kept(strokes: readonly Stroke[], from: Spot): Required<Pick<CroquisNote, 'away' | 'strokes'>> {
  const places = strokes.flat()
  const middle = (k: 0 | 1) => (Math.min(...places.map((place) => place[k])) + Math.max(...places.map((place) => place[k]))) / 2
  const [x, y] = [middle(0), middle(1)]
  return {
    away: [hundredth(x - from[0]), hundredth(y - from[1])],
    strokes: strokes.map((stroke) => stroke.map(([px, py, pressure]) => [hundredth(px - x), hundredth(py - y), hundredth(pressure)] as const)),
  }
}

const hundredth = (value: number) => Math.round(value * 100) / 100
