import type { Id } from '../core/types'
import type { Model } from './types'
import { models } from './models'
import { sizeOf as furnitureSize, type Size } from './model'
import { people, personOf } from './people'

/** Furniture, finishes and their textures, the same for every project. */
export { finishLibrary } from './finishes'
export { textureOf } from './texture'
export { models }
export { people }
export { isPerson, personOf, seatsAround, silhouetteOf, type Person, type PersonChoice, type Silhouette } from './people'
export type { LibraryPiece, Model, Texture, TextureOf } from './types'

const byId = new Map(models.map((model) => [model.id, model]))

/** The people too, which are not in `models` because they are chosen and shown by themselves. `Model.group` does not name theirs yet. */
export const modelOf = (id: Id): Model | undefined => byId.get(id) ?? (personOf(id) as Omit<Model, 'group'> as Model | undefined)

export const sizeOf = (model: Model, variant?: string): Size => personOf(model.id)?.sizeOf(variant) ?? furnitureSize(model, variant)
