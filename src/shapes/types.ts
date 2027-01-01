import type { ElementType, Id, LayerRole } from '../core/types'
import type { Polygon } from '../plan'

/**
 * What a piece is, so that the viewer and the drawings know how to treat it. A `lining` is a thin skin that only gives a surface
 * its look: it is not a part of the building, so it is in no drawing and no quantity.
 */
export type PieceRole =
  | 'layer' | 'body' | 'step' | 'frame' | 'glass' | 'leaf' | 'rail' | 'furniture' | 'lining'

/**
 * One closed volume with a single look, in project axes and metres: x and y in plan, z up.
 * Triangles turn anticlockwise seen from outside. Vertices are shared between triangles.
 */
export interface Piece {
  role: PieceRole
  /** A finish of the project, or null when none is chosen: it is then shown in a neutral look. */
  finish: Id | null
  /** Overrides the colour of the finish. */
  colour?: string
  /** For a wall, slab or roof layer. Steps have one, `unknown`, while the thickness of their stair is not known. */
  layer?: LayerRole
  /** For the finish of the edge of a floor: that of the layer behind it, of which it is a part. */
  behind?: Id | null
  /** For the lining of a floor or of a ceiling: the slab or the roof that carries it, with which it is hidden and moved. */
  carrier?: { storey: Id; isRoof: boolean }
  /** For the glass of a bay, which opens as a door does: nobody says which of its panels, so a visitor goes through each of them. */
  isWayThrough?: true
  positions: Float32Array
  indices: Uint32Array
}

export type Volume = Pick<Piece, 'positions' | 'indices'>

/** The volumes of one element. Openings are cut out of their wall and carry their own frame, glass and leaf. */
export interface Shape {
  id: Id
  type: ElementType
  /** Someone of the library, who gives the scale: people are shown or hidden by themselves. */
  isPerson?: true
  storey: Id
  pieces: Piece[]
  /** The flat outline shown instead of a volume while a height is unknown. `z` is null when even its level is unknown. */
  outline?: { polygon: Polygon; z: number | null }
  /** In French, ready to display: why the volume is incomplete or missing. Empty when it is complete. */
  incomplete: string[]
}
