import type { Sheet } from '../core/types'
import { figureOf, metres } from './figures'
import type { Of, Reading, Unit } from './types'

/** A figure with its length in metres, and how long it is on the picture. */
export interface Measure {
  figure: Of<'figure'>
  length: number
  pixels: number
}

/** The scale of a sheet, from its figures. */
export interface Scale {
  metresPerPixel: number
  measures: Measure[]
  /** Figures whose length is far from what they measure on the drawing: misread, or wrongly written. */
  strange: Measure[]
  /** Figures that can be read in two ways, which both fit the drawing. */
  doubtful: Array<{ measure: Measure; other: string }>
}

/** A figure further than this from the drawing is strange: a share of its length, and what the eye may miss at both ends, in pixels. */
const STRANGE = { share: 0.08, pixels: 14 }
/** Shorter figures say little about the scale, in pixels. */
const LEAST = 20
const UNITS: readonly Unit[] = ['m', 'cm', 'mm']

/** Null when nothing gives the scale: no figure, or figures whose unit is not known. */
export function scaleOf({ unit, things }: Reading, sheet: Sheet): Scale | null {
  const read = things.flatMap((thing) => {
    if (thing.kind !== 'figure') return []
    const readings = [thing.text, thing.others?.text].flatMap((text) => {
      const figure = text === undefined ? null : figureOf(text)
      return figure && figure.number > 0 ? [{ text: text!, figure }] : []
    })
    return readings.length > 0 ? [{ thing, readings, pixels: Math.hypot(thing.ends[0][0] - thing.ends[1][0], thing.ends[0][1] - thing.ends[1][1]) }] : []
  })
  const clear = read.filter(({ readings }) => readings.length === 1)
  const sure = (clear.length > 0 ? clear : read).flatMap(({ readings: [first], pixels }) => {
    const { figure } = first!
    return pixels >= LEAST && (figure.unit ?? unit) ? [{ ratio: metres(figure, figure.unit ?? unit!) / pixels, weight: pixels }] : []
  })
  const metresPerPixel = sheet.placed?.metresPerPixel ?? median(sure)
  if (metresPerPixel === null) return null

  const farOf = ({ length, pixels }: Measure) => Math.abs(length - pixels * metresPerPixel)
  const isStrange = (measure: Measure) => farOf(measure) > Math.max(STRANGE.share * measure.length, STRANGE.pixels * metresPerPixel)
  const doubtful: Scale['doubtful'] = []
  const measures = read.map(({ thing, readings, pixels }): Measure => {
    const [first, second] = readings.map(({ text, figure }): Measure => {
      const as = (length: number): Measure => ({ figure: { ...thing, text }, length, pixels })
      const said = metres(figure, figure.unit ?? unit ?? 'm')
      // The drawing tells metres from centimetres when a sheet mixes them.
      return [said, ...UNITS.map((one) => metres({ ...figure, unit: one }, one))].map(as).find((one) => !isStrange(one)) ?? as(said)
    }) as [Measure, Measure?]
    if (!second) return first
    const [nearest, other] = farOf(second) < farOf(first) ? [second, first] : [first, second]
    if (!isStrange(other)) doubtful.push({ measure: nearest, other: other.figure.text })
    return nearest
  })
  return { metresPerPixel, doubtful, measures: measures.filter((one) => !isStrange(one)), strange: measures.filter(isStrange) }
}

/** The middle one, each counting for its weight: a few wrong figures change nothing. */
function median(ratios: ReadonlyArray<{ ratio: number; weight: number }>): number | null {
  const sorted = [...ratios].sort((a, b) => a.ratio - b.ratio)
  let left = sorted.reduce((sum, { weight }) => sum + weight, 0) / 2
  return sorted.find(({ weight }) => (left -= weight) <= 0)?.ratio ?? null
}
