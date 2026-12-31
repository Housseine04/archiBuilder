import type { Finish, Id } from '../core/types'
import type { Piece } from '../shapes/types'

/** An object of the library. Built at its natural size, centred on its place on the floor, its back towards +y. */
export interface Model {
  id: Id
  /** In French. */
  name: string
  group: 'Séjour' | 'Repas' | 'Chambre' | 'Cuisine' | 'Bains' | 'Bureau' | 'Extérieur'
  size: readonly [width: number, depth: number, height: number]
  /** Basic shapes to choose from, such as a round or rectangular table. The first is the usual one. */
  variants: Array<{ id: string; name: string }>
  build(variant?: string): LibraryPiece[]
  /** The drawing symbol in plan, seen from above, in the same axes: closed or open lines. */
  symbol(variant?: string): Array<{ points: Array<readonly [number, number]>; closed: boolean }>
}

/** `tint` marks the pieces that take the colour chosen by the architect. */
export type LibraryPiece = Omit<Piece, 'finish' | 'role'> & { colour: string; tint: boolean }

/** A seamless square of a finish, computed from its pattern and colour: no image file is loaded. */
export interface Texture {
  /** Side of the square in the real world, in metres. */
  size: number
  pixels: number
  /** Red, green, blue, alpha, row by row from the bottom. */
  colour: Uint8ClampedArray
  /** Same layout, tangent space, y up. Null for a flat surface. */
  normal: Uint8ClampedArray | null
  roughness: number
  metalness: number
}

export type TextureOf = (finish: Pick<Finish, 'pattern' | 'colour'>, pixels: number) => Texture
