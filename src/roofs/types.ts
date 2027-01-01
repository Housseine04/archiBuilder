import type { Id, Point } from '../core/types'
import type { Polygon } from '../plan/polygon'
import type { Volume } from '../shapes/types'

/**
 * Sloped roofs, without any screen. Lengths and heights in metres, angles in degrees, plan axes of the project.
 * The top surface passes at one height above the whole outline. With an overhang it goes on further down, past the outline.
 */

export type Spot = readonly [x: number, y: number, z: number]

// ---------------------------------------------------------------- what is given

/** A roof whose values are all known. `readRoof` makes it from the project. */
export interface RoofForm {
  /** The outline, anticlockwise, then the holes, clockwise. `sides[i]` is the side from point i to the next one. Arcs are short segments. */
  rings: Array<{ points: Point[]; sides: number[] }>
  sides: ReadonlyMap<number, SideForm>
  /** Height of the top surface above the outline. */
  top: number
  /** Height above `top` where the roof is cut flat. */
  flatAbove: number | null
  /** How the layers end at the eaves: upright, or at right angles to the slope. */
  eaves: 'plumb' | 'square'
  /** Thicknesses from top to bottom, at right angles to the slope. */
  layers: readonly number[]
  windows: readonly WindowForm[]
  dormers: readonly DormerForm[]
}

/** What one side does. A side that is absent is a gable without overhang. */
export interface SideForm {
  /** Null for a gable. */
  slope: number | null
  overhang: number
  /** Height of the gable under the slope: a half hip. 0 for an ordinary side. */
  gable: number
  /** A second slope, from a height above the start of the first one: a mansard. */
  upper: { from: number; slope: number } | null
}

/** Where something is in the slope of a side. */
export interface PlaceForm {
  id: Id
  /** In French, such as "la lucarne « Nord »". */
  name: string
  side: number
  /** Along the side, from its first point to the nearest edge. */
  position: number
  /** From the outline to the lowest edge, measured up the slope, from one slope to the other for a mansard. */
  up: number
  width: number
}

/** A roof window. Its reveals are at right angles to the slope. */
export interface WindowForm extends PlaceForm {
  /** Measured up the slope. */
  length: number
}

/** A dormer: upright walls that stand on the slope, and its own roof, made of the same layers. */
export interface DormerForm extends PlaceForm {
  /** From the slope to the top of its roof, at the front face. */
  height: number
  /** Thickness of its walls. */
  walls: number
  /** Slopes of its roof, that rise from its front and from its two sides. Both null: a flat one. */
  front: number | null
  sides: number | null
  overhang: number
}

// ---------------------------------------------------------------- what is made

/** One plane of a surface, as seen from above. Its height is rise[0]·x + rise[1]·y + level. */
export interface Plane {
  /** The sides from which it rises: several when they are in line. None for a flat top. */
  sides: readonly number[]
  /** 1 for the second slope of a side. */
  run: 0 | 1
  /** In degrees. */
  slope: number
  rise: Point
  level: number
  polygon: Polygon
}

/** A surface of the roof, such as its top, its underside, or the limit between two layers. */
export type Surface = Plane[]

/**
 * `break`: where a slope changes without turning, as in a mansard. `step`: the foot and the head of an upright face between two planes.
 * `eaves`: the low edge of a slope. `verge`: any other edge.
 */
export type LineKind = 'ridge' | 'hip' | 'valley' | 'break' | 'step' | 'eaves' | 'verge'

export interface RoofLine {
  kind: LineKind
  from: Spot
  to: Spot
}

export interface BuiltRoof {
  form: RoofForm
  /** From the top to the underside: one more than there are layers. Openings are not cut out. */
  surfaces: Surface[]
  /** What one sees from below, with the ceilings of the dormers. Heights and areas are measured to it. */
  ceiling: Surface
  lines: RoofLine[]
  /** One closed volume for each layer, openings cut out. */
  layers: Volume[]
  windows: WindowHole[]
  dormers: Dormer[]
  /** In French, why some openings have no place in the roof: it is drawn without them. */
  left: string[]
}

/** The opening left for a roof window. The corners go round anticlockwise as one looks at the roof from outside, from the lowest edge. */
export interface WindowHole {
  id: Id
  outside: [Spot, Spot, Spot, Spot]
  inside: [Spot, Spot, Spot, Spot]
}

export interface Dormer {
  id: Id
  layers: Volume[]
  /** The front wall, whole: the opening in it is left to whoever places a window there. */
  front: Volume
  cheeks: Volume
  lines: RoofLine[]
  /** The front face seen from outside, anticlockwise from its lowest left corner. */
  face: Spot[]
}

/** The reason is in French, ready to follow "n'a pas encore de volume : ". */
export type Answer<T> = { ok: true; made: T } | { ok: false; reason: string }
