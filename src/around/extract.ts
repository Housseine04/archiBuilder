import type { Id, Point } from '../core/types'
import type { Polygon } from '../plan/polygon'
import type { Globe } from './frame'

/** What the maps gave, as their file keeps it. Apart from everything that is shown of it, so that the server reads it without the drawings. */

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
