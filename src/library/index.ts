import type { Id } from '../core/types'
import type { Model } from './types'
import { models } from './models'

/** Furniture, finishes and their textures, the same for every project. */
export { finishLibrary } from './finishes'
export { sizeOf } from './model'
export { textureOf } from './texture'
export { models }
export type { LibraryPiece, Model, Texture, TextureOf } from './types'

const byId = new Map(models.map((model) => [model.id, model]))

export const modelOf = (id: Id): Model | undefined => byId.get(id)
