import type { Id, Point, Question, Value } from '../core/types'
import type { Polygon } from '../plan/polygon'
import type { Volume } from '../shapes/types'

/**
 * The ground around and under a building, in project axes and metres, heights above level 0,00 unless said otherwise.
 * `Ground` holds what the architect gives. Everything else is worked out from it, with the building of the project.
 */

// What the architect gives belongs to the format of the project.
export type { Dig, DigSide as Side, Ground, LandHeight, LandMark } from '../core/types'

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
  /** In French, ready to display: contradictions, and what cannot be drawn or dug as it is given. */
  problems: string[]
  /**
   * The parts of the building that may stand in the ground and miss a height or a thickness, which the core asks for. Until then there is
   * earth in their place: a drawing of the terrain must say that it is not complete.
   */
  incomplete: Id[]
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

/** The ground as the 3D view shows it and as a visitor walks on it. It can be sent from a worker to a page as it is. */
export interface Land {
  earth: Volume | null
  /** The ground outside what the architect drew of it. Null when it goes on everywhere. */
  beyond: Volume | null
  /** The retaining walls. */
  walls: Volume[]
  /** The land before anything was dug. Read it with `heightOfLand` of at.ts. */
  surface: Surface
  outline: Polygon
  /** The height outside the outline, when it has one of its own. */
  level: number | null
  /** The lowest and the highest land at the foot of the building. */
  foot: { low: number; high: number }
  /** Two opposite corners of the box around what is dug beside the building. */
  dug: { from: Place; to: Place } | null
  /** In French, ready to display: what is not known of this ground. */
  notes: string[]
}
