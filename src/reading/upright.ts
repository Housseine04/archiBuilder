import type { Point, Sheet } from '../core/types'
import { axisOf, type Span } from './axis'
import { elevationOf } from './levels'
import { eyeOf, placeOf, shifted, spansOf } from './place'
import { scaleOf, type Scale } from './scale'
import type { Part, Place, Reading } from './types'

/** A section or a façade: heights from level 0.00, and places along the drawing. */
export interface Upright {
  place: Place
  scale: Scale
  /** In metres, from a distance in pixels from the top of the picture. */
  elevation(y: number): number
  /** From an unknown place on the left. */
  along(x: number): number
}

/** Null when nothing gives the scale or the heights. Written levels count like figures. */
export function uprightOf(reading: Reading, parts: readonly Part[], sheet: Sheet): Upright | null {
  const near = eyeOf(parts)
  const marks = reading.things.flatMap((thing) => (thing.kind === 'level' ? elevationOf(thing, reading) : [])).sort((a, b) => b.thing.at[1] - a.thing.at[1])
  if (marks.length === 0) return null
  const [low, high] = [marks[0]!, marks.at(-1)!]
  const rise = low.thing.at[1] - high.thing.at[1]
  const scale = scaleOf(reading, sheet) ?? (rise > near && high.value > low.value ? { metresPerPixel: (high.value - low.value) / rise, measures: [], strange: [], doubtful: [] } : null)
  if (!scale) return null
  const between = marks.slice(1).flatMap((mark, i): Span[] => {
    const below = marks[i]!
    return mark.value > below.value && below.thing.at[1] - mark.thing.at[1] > near ? [{ id: mark.thing.id, from: -below.thing.at[1], to: -mark.thing.at[1], length: mark.value - below.value, line: mark.thing.at[0] }] : []
  })
  const up = axisOf([...spansOf(scale, 'up', near), ...between], scale.metresPerPixel, near)
  const across = axisOf(spansOf(scale, 'across', near), scale.metresPerPixel, near)
  const shifts = marks.map(({ thing, value }) => value - up.metres(-thing.at[1])).sort((a, b) => a - b)
  const place = shifted(placeOf(across, up, scale.metresPerPixel, near), [0, Math.round(shifts[shifts.length >> 1]! * 1000) / 1000])
  return { scale, place, elevation: (y) => place.metres([0, y])[1], along: (x) => place.metres([x, 0])[0] }
}
