import type { Command, Id, Opening, Point, Room } from '../core/types'

/**
 * Reading a sheet with the architect's own Claude, without any screen or network.
 * The app cuts the straight picture into a few parts, Claude answers with one short line for each thing it saw, and the app does all the rest:
 * it checks the lines, matches the sheets, adds up the figures and proposes commands. Nothing here calls Claude.
 */

// ---------------------------------------------------------------- what Claude looks at

/** A part of the straight picture, in its pixels, y going down. */
export type Box = readonly [left: number, top: number, right: number, bottom: number]

/** One picture that Claude looks at. */
export interface Part {
  box: Box
  /** Size of the box once enlarged or reduced. The strip with the code comes below it. */
  width: number
  height: number
  /** Written on the picture and nowhere else: a reading that does not give it back was made without looking. */
  code: string
}

/** What to look at on one sheet: first the whole drawing, then the parts that hold figures. */
export interface Views {
  parts: Part[]
  /** Share of the small signs that one of the parts shows large enough to be read. */
  legible: number
}

// ---------------------------------------------------------------- what Claude saw

export type Unit = 'm' | 'cm' | 'mm'

interface Base {
  /** The same each time the lines are read again. */
  id: Id
  /** In pixels of the straight picture, from its top left corner. */
  at: Point
  /** From 0 to 1. */
  certainty: number
  /** What else a figure may say, when Claude hesitates between two readings of it. */
  others?: { readonly [field in Figured]?: string }
}

type Ends = readonly [Point, Point]

/** Points joined by sides. `arcs[i]` is a point of the curve that the side from point i follows. An outline goes back to its first point. */
export interface Drawn {
  points: Point[]
  arcs?: Readonly<Record<number, Point>>
}

/** What a void is called when the sheet does not name it. */
export const VOID = 'Vide'

/** The figures of a thing. */
export type Figured = 'text' | 'width' | 'height' | 'sill' | 'thickness' | 'risers'

/** Figures stay texts, exactly as written: the app gives them a unit and a meaning. */
export type Thing = Base & (
  | { kind: 'figure'; ends: Ends; text: string }
  | { kind: 'level'; text: string; name?: string }
  | Drawn & { kind: 'wall'; role: 'external' | 'bearing' | 'partition'; thickness?: string }
  /** `wall` is missing on a section or a façade, where the two ends are opposite corners. */
  | { kind: 'opening'; type: Opening['kind']; wall?: Id; ends: Ends; swing?: Point; width?: string; height?: string; sill?: string }
  | { kind: 'room'; use: Room['use']; name: string; area?: string }
  /** Where a room ends without a wall. */
  | Drawn & { kind: 'limit' }
  | Drawn & { kind: 'stair'; width?: string; risers?: string; steps?: readonly [first: number, last: number] }
  | { kind: 'block'; type: 'pillar' | 'lift'; ends: Ends }
  | Drawn & { kind: 'railing'; height?: string }
  /** The outline of a floor or of a roof on a plan, and a hole in a floor. */
  | Drawn & { kind: 'slab' }
  | Drawn & { kind: 'hole' }
  /** One slope for each side: as it is written, empty when it is not, null for a gable. Without them the roof is flat. */
  | Drawn & { kind: 'roof'; slopes?: ReadonlyArray<string | null> }
  /** Top and bottom of a floor that a section cuts. */
  | { kind: 'floor'; ends: Ends; thickness?: string }
  | { kind: 'section'; ends: Ends; name: string }
  /** `rotation` in degrees, anticlockwise: 0 when its back is at the top of the sheet. */
  | { kind: 'item'; model: Id; rotation: number }
  /** A neighbour, a street line: kept apart from the building. */
  | { kind: 'apart'; ends: Ends; what: 'neighbour' | 'street' | 'other' }
  | { kind: 'unreadable'; text: string }
)

export type Kind = Thing['kind']
export type Of<K extends Kind> = Extract<Thing, { kind: K }>

export interface Reading {
  /** What the sheet says that it is. Only the architect decides. */
  shows: { kind: 'plan' | 'section' | 'elevation'; name?: string; certainty: number } | null
  unit: Unit | null
  things: Thing[]
}

/** Lines that were not understood. Everything else of the reading stays. */
export interface Problem {
  line: number
  /** In French. */
  text: string
}

/** What is kept of one sheet, beside the project. The lines are read again each time, so a better reader needs no new request. */
export interface KeptReading {
  sheet: Id
  lines: string
  parts: Part[]
  /** In milliseconds since 1970. */
  at: number
  /** What was already put in the project, so that something the architect removed does not come back. */
  used: Id[]
}

// ---------------------------------------------------------------- what the architect sees

/** What a sheet may show, for the architect to confirm. */
export interface Suggestion {
  shows: { kind: 'plan' | 'section' | 'elevation'; id: Id | null; name: string }
  /** From 0 to 1. */
  certainty: number
  /** In French: the clues. */
  reasons: string[]
}

/** How a sheet lies in the building. */
export interface Place {
  /** From pixels to metres, along the sides of the sheet: exact where a written figure ends, and to the centimetre elsewhere. */
  metres(at: Point): Point
  /** Whether written figures give this place, in both directions. Elsewhere it is measured on the picture. */
  isWritten(at: Point): boolean
  /** As measured, without going to the nearest figure. */
  measured(at: Point): Point
  /** Where written figures end, across the sheet and up, in metres. */
  written: readonly [readonly number[], readonly number[]]
  /** To the axes of the project, when the sheet was laid down turned. */
  lay(point: Point): Point
  /** In degrees. */
  turn: number
  metresPerPixel: number
  /** What a measure on the picture may miss, in metres. */
  precision: number
}

/** Something for the architect to look at, in French: a figure that does not fit its drawing, a line that was refused. */
export interface Note {
  sheet: Id
  /** In pixels of the straight picture. */
  at: Point | null
  text: string
}

/** What one thing of a reading adds to the project, for Claude to propose. */
export interface Step {
  thing: Id
  commands: Command[]
}
