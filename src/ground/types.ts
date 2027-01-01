import type { Height, Id, Param, Path, Point, Question, Value } from '../core/types'
import type { Polygon } from '../plan/polygon'

/**
 * The ground around and under a building, in project axes and metres, heights above level 0,00 unless said otherwise.
 * `Ground` holds what the architect gives. Everything else is worked out from it, with the building of the project.
 */

// ---------------------------------------------------------------- what the architect gives

/** A height on the land: above level 0,00, or above the sea as on the plan of a surveyor. */
export interface LandHeight {
  above: 'zero' | 'sea'
  value: Value
}

export type LandMark = { id: Id; name?: string } & (
  | { kind: 'point'; at: Point; height: LandHeight }
  /** With `end`, the line goes evenly from one height to the other, as a kerb does. Without, it is level, as a contour line. */
  | { kind: 'line'; path: Path; height: LandHeight; end?: LandHeight }
  /** Two flat areas that touch have an upright step between them. Inside a larger one, the smaller one counts. */
  | { kind: 'flat'; outline: Path; height: LandHeight }
)

/** What holds the ground on one side of something dug. */
export type Side =
  /** A retaining wall around the outline, from the bottom up to the ground. */
  | { hold: 'wall'; thickness: Param }
  /** In degrees from the horizontal. */
  | { hold: 'slope'; angle: Param }
  /** Cut upright: against the building, or where one comes in. */
  | { hold: 'nothing' }

export type Dig = { id: Id; name?: string } & (
  /** A light well or a yard. One side for each side of the outline, which is the clear space at the bottom. */
  | { kind: 'well'; outline: Path; bottom: Height; sides: Side[] }
  /** A ramp along its centre line, with an even slope. */
  | { kind: 'ramp'; path: Path; width: Param; from: Height; to: Height; left: Side; right: Side }
)

export interface Ground {
  /** How far the ground is drawn, such as the limits of the plot. */
  outline: Path
  marks: LandMark[]
  digs: Dig[]
}

/** Heights of a public map, in project axes and above the sea. Where the architect gave marks, the map no longer counts. */
export interface Relief {
  /** Distance between two neighbouring places. */
  step: number
  points: ReadonlyArray<readonly [x: number, y: number, altitude: number]>
}

/** How the land lies against the sea. Both may be missing: the marks above level 0,00 are then the only ones that count. */
export interface Sea {
  /** Height of level 0,00 above the sea. */
  zero: Value
  relief?: Relief
}

// ---------------------------------------------------------------- what is worked out

/** z = a·x + b·y + c. */
export type Plane = readonly [a: number, b: number, c: number]

export type Place = readonly [x: number, y: number, z: number]

/** The land before anything was dug or built, as triangles that turn anticlockwise. */
export interface Surface {
  points: Place[]
  triangles: Array<readonly [number, number, number]>
  /** The first triangles, this many, lie between given heights. The others carry on the height of the nearest one. */
  given: number
}

/** Ground that is taken away: everything above a flat or sloping bottom, up to a height. Infinity: up to the sky. */
export interface Cut {
  polygon: Polygon
  bottom: Plane
  high: number
  /** `air` is the space above a floor of the building. */
  by: 'dig' | 'building' | 'air'
}

/** A part of a retaining wall, up to the level of the ground beside it. */
export interface Retaining {
  dig: Id
  polygon: Polygon
  bottom: Plane
}

export interface Terrain {
  outline: Polygon
  surface: Surface
  cuts: Cut[]
  walls: Retaining[]
}

/** A missing height, thickness or angle. `in` is where its answer goes: a mark, a dig, or the height of level 0,00 above the sea. */
export interface GroundQuestion {
  id: Id
  /** In French, ready to display. */
  text: string
  in: { mark: Id; field: 'height' | 'end' } | { dig: Id; field: 'bottom' | 'from' | 'to' | 'width' | 'thickness' | 'angle' } | 'zero'
  candidates: Question['candidates']
}

export interface GroundReading {
  /** Null while nothing gives a height, or while two given heights contradict each other. */
  terrain: Terrain | null
  questions: GroundQuestion[]
  /** In French, ready to display: contradictions, and what cannot be dug as it is given. */
  problems: string[]
}

/**
 * A part of the top of the ground in a vertical drawing. `given` lies between given heights, `extended` beyond them, `dug` at the
 * bottom or on the slopes of a dig.
 */
export interface GroundLine {
  kind: 'given' | 'extended' | 'dug'
  points: Point[]
}

/** The ground cut by a vertical plane: across the drawing as `across` of src/draw/faces gives it, and height. */
export interface GroundSection {
  earth: Polygon[]
  walls: Polygon[]
  top: GroundLine[]
  /** The land as it was, where something is dug or built. */
  before: Point[][]
}

/** The ground against a façade. */
export interface GroundFacade {
  /** At the foot of the first face that one meets, from the left to the right. */
  top: GroundLine[]
  /** Everything below the top, down to `low`. It hides the building. */
  earth: Polygon
  /** The outline of the building under the ground. */
  buried: Point[][]
}
