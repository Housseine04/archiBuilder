import type { LibraryPiece, Model } from './types'
import { join, type Mesh } from './mesh'

export type Line = ReturnType<Model['symbol']>[number]
export type Size = Model['size']

/** One basic shape of a model, with its own size. */
export interface Variant {
  id: string
  name: string
  size: Size
  pieces(): LibraryPiece[]
  symbol(): Line[]
}

const sizes = new Map<string, Size>()

/** The first variant is the usual one. It gives the model its size, and stands in for a variant that no longer exists. */
export function model(id: string, name: string, group: Model['group'], variants: readonly [Variant, ...Variant[]]): Model {
  const chosen = (variant?: string) => variants.find((one) => one.id === variant) ?? variants[0]
  for (const variant of variants) sizes.set(`${id}/${variant.id}`, variant.size)
  return {
    id, name, group,
    size: variants[0].size,
    variants: variants.map(({ id, name }) => ({ id, name })),
    build: (variant) => chosen(variant).pieces(),
    symbol: (variant) => chosen(variant).symbol(),
  }
}

/** The size of one variant: `Model.size` is the size of the usual one. */
export const sizeOf = (model: Model, variant?: string): Size => sizes.get(`${model.id}/${variant}`) ?? model.size

export function piece(colour: string, tint: boolean, ...meshes: Mesh[]): LibraryPiece {
  const { positions, indices } = join(...meshes)
  return { colour, tint, positions: new Float32Array(positions), indices: new Uint32Array(indices) }
}
