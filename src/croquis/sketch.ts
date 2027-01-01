import type { CroquisAnchor, Id } from '../core/types'
import type { Spot } from '../draw/types'
import type { Pad } from './pad'
import type { Target } from './types'

/** The field on which every croquis is composed, in millimetres: what an A3 sheet leaves beside its title block. */
export const FIELD = { width: 316, height: 271 }
/** Kept for the title, above the drawing. */
export const HEAD = 24

/** Something that the model says, and where it can be read on this croquis. */
export interface Fact {
  /** The same as long as it speaks of the same thing. */
  id: Id
  text: string
  on: CroquisAnchor
  /** What a line goes to from the note. Null for the croquis as a whole. */
  spot: Spot | null
  /** Where the text begins, when the drawing keeps a place for it: no line is needed there. */
  under?: Spot
}

/** A croquis without its notes. */
export interface Sketch {
  pad: Pad
  facts: Fact[]
  targets: Target[]
  /** Where something is on this croquis. Null when it is not there. */
  spotOf(on: CroquisAnchor): Spot | null
  missing: string[]
  /** The direction of sight in plan, in degrees from +x, for a view that can be turned. */
  towards?: number
}

/** Scales of a croquis, in millimetres for a metre. Only these are used, so that a small change does not draw everything again. */
const SCALES = [0.25, 0.3, 0.4, 0.5, 0.6, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 25, 30, 35, 40, 50]

/** The largest scale at which something has its place. */
export const scaleFor = (size: Spot, place: Spot): number =>
  SCALES.findLast((scale) => size[0] * scale <= place[0] && size[1] * scale <= place[1]) ?? SCALES[0]!
