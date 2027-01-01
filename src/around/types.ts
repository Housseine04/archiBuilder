import type { Id, Point, Surroundings } from '../core/types'
import type { Land } from '../ground'
import type { Polygon } from '../plan/polygon'
import type { Globe } from './frame'

/**
 * The real neighbourhood of a project: where it comes from, how it is kept, and what the viewer and the plan of the site get.
 * An extract has axes of its own: x to the east and y to the north of its centre, z above the sea, all in metres.
 * The project only holds what the architect decides, in `settings.around`. The extract is a file beside it.
 */

export type { Globe } from './frame'
export type { Surroundings } from '../core/types'

// ---------------------------------------------------------------- what the maps gave

/** What the maps know of a building. Nothing is added here: what is missing stays null. */
export interface Neighbour {
  id: Id
  footprint: Polygon[]
  /** Its real faces, when the map has them: places above the sea, and the corners of each face. */
  volume: { points: Float64Array; faces: number[][] } | null
  /** From the ground to the highest point. */
  height: number | null
  storeys: number | null
  /** What it leaves open below, for a bridge or a passage: a height, or a number of storeys. */
  under: { height: number } | { storeys: number } | null
}

export interface Tree {
  id: Id
  at: Point
  height: number | null
}

/** Their order is part of the file of an extract and of the picture of the ground. */
export const GROUND_KINDS = ['street', 'pavement', 'green', 'water'] as const
export type GroundKind = (typeof GROUND_KINDS)[number]

/** Heights above the sea at the crossings of a square grid, row by row from the south-west. */
export interface Relief {
  /** Distance from the centre of the extract to its west and south edges. */
  reach: number
  step: number
  /** Crossings in one row. */
  across: number
  heights: Float64Array
}

/** Where a part of the extract comes from. The credit is written as its licence asks. */
export interface Source {
  id: string
  /** In French: « Bâtiments en 3D ». */
  gives: string
  credit: string
  /** Written out on paper, a link on a screen. */
  link: string
  licence: string
  /** Date of the edition, as the service names it. */
  edition: string
}

export interface Extract {
  format: 1
  id: Id
  centre: Globe
  radius: number
  /** Day of the collection: 2026-12-31. */
  collected: string
  sources: Source[]
  relief: Relief
  neighbours: Neighbour[]
  trees: Tree[]
  grounds: Array<{ kind: GroundKind; area: Polygon }>
  /** True when streets come as lines: their width on the picture is then only a drawing convention. */
  hasDrawnStreets: boolean
}

// ---------------------------------------------------------------- what is shown

/** How the height of a neighbour or a tree is known, from the surest to the least sure. `unknown`: only its outline is shown. */
export type HeightFrom = 'measured' | 'architect' | 'storeys' | 'rule' | 'unknown'

/** Triangles, ready for the graphics card. In project axes, 0 at level 0.00. */
export interface Mesh {
  positions: Float32Array
  /** Four numbers for each vertex, 32767 for 1. The last one is not used. */
  normals: Int16Array
  triangles: Uint32Array
}

/** The ground as a picture laid on the relief: how far each place is from the edge of a street, of a pavement, of green and of water. */
export interface GroundPicture {
  /** Four bytes for each place, in the order of `GROUND_KINDS`. 128 is the edge, more is inside. */
  distances: Uint8Array
  size: number
  /** From a place of the project to a place of the picture, between 0 and 1: u = a·x + b·y + c, v = d·x + e·y + f. */
  place: readonly [a: number, b: number, c: number, d: number, e: number, f: number]
}

/** Numbers for each thing that stands, in the order that `owners` gives: middle in plan, radius in plan, height of its ground, then of its top, and 1 when its height is estimated. The viewer keeps the next one: 1 when it is lowered. */
export const OWNER = 8

/** Everything that the viewer needs. All of it can be transferred from a worker. */
export interface AroundModel {
  /** Neighbours first, then trees. The viewer lowers those that hide the building. */
  standing: Float32Array
  volumes: Mesh & { owners: Uint16Array }
  /** The ends of every line, six numbers each. */
  edges: { ends: Float32Array; owners: Uint16Array }
  /** Middle and radius of each crown. */
  crowns: { balls: Float32Array; owners: Uint16Array }
  relief: Mesh
  /** Heights of the ground from level 0.00, at the crossings of the relief: see `groundUnder` in model/under.ts. */
  levels: { across: number; heights: Float32Array }
  /** The land that counts in their place, inside its outline. */
  land: LandShape | null
  ground: GroundPicture
  /** What the building covers, where the ground is cut out. */
  footprint: Polygon[]
  /** Middle in plan and radius of what is shown: it melts into the horizon near the edge. */
  centre: Point
  radius: number
  /** Lowest and highest place, for the light. */
  low: number
  high: number
  /** How many neighbours are shown by each kind of height, for the legend. */
  counts: Record<HeightFrom, number>
  /** Those near the building, for the croquis. */
  beside: Beside[]
}

/** A neighbour as a drawing needs it, in project axes. */
export interface Beside {
  footprint: Polygon[]
  /** Of its top, from level 0.00. Null when only its outline is known. */
  height: number | null
}

/** The land that the architect drew, as `heightOfLand` of src/ground reads it. */
export type LandShape = Pick<Land, 'outline' | 'surface' | 'level' | 'foot'>

/** What a model is made from: see `orderOf`. */
export interface ModelOrder {
  around: Surroundings
  north: number
  /** What the building covers in plan, in project axes. The relief is cut out there. */
  footprint: Polygon[]
  /** With storeys below the ground, nothing closes the cut. */
  hasBasement: boolean
  /** Inside its outline the relief of the maps is cut out, and everything stands on this land. */
  land?: LandShape
}

/** Why there is no model yet. */
export type Waiting = 'zero' | 'north'
