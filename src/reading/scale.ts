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
}

/** A figure further than this from the drawing is strange: a share of its length, and what the eye may miss at both ends, in pixels. */
const STRANGE = { share: 0.08, pixels: 14 }
/** Shorter figures say little about the scale, in pixels. */
const LEAST = 20
const UNITS: readonly Unit[] = ['m', 'cm', 'mm']

/** Null when nothing gives the scale: no figure, or figures whose unit is not known. */
export function scaleOf({ unit, things }: Reading, sheet: Sheet): Scale | null {
  const read = things.flatMap((thing) => {
    const figure = thing.kind === 'figure' ? figureOf(thing.text) : null
    return thing.kind === 'figure' && figure && figure.number > 0 ? [{ thing, figure, pixels: Math.hypot(thing.ends[0][0] - thing.ends[1][0], thing.ends[0][1] - thing.ends[1][1]) }] : []
  })
  const sure = read.flatMap(({ figure, pixels }) => (pixels >= LEAST && (figure.unit ?? unit) ? [{ ratio: metres(figure, figure.unit ?? unit!) / pixels, weight: pixels }] : []))
  const metresPerPixel = sheet.placed?.metresPerPixel ?? median(sure)
  if (metresPerPixel === null) return null

  const isStrange = (length: number, pixels: number) =>
    Math.abs(length - pixels * metresPerPixel) > Math.max(STRANGE.share * length, STRANGE.pixels * metresPerPixel)
  const measures = read.map(({ thing, figure, pixels }): Measure => {
    const said = metres(figure, figure.unit ?? unit ?? 'm')
    // The drawing tells metres from centimetres when a sheet mixes them.
    const length = [said, ...UNITS.map((one) => metres({ ...figure, unit: one }, one))].find((one) => !isStrange(one, pixels)) ?? said
    return { figure: thing, length, pixels }
  })
  return {
    metresPerPixel,
    measures: measures.filter(({ length, pixels }) => !isStrange(length, pixels)),
    strange: measures.filter(({ length, pixels }) => isStrange(length, pixels)),
  }
}

/** The middle one, each counting for its weight: a few wrong figures change nothing. */
function median(ratios: ReadonlyArray<{ ratio: number; weight: number }>): number | null {
  const sorted = [...ratios].sort((a, b) => a.ratio - b.ratio)
  let left = sorted.reduce((sum, { weight }) => sum + weight, 0) / 2
  return sorted.find(({ weight }) => (left -= weight) <= 0)?.ratio ?? null
}
