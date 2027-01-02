import type { DrawingStyle, Finish, Id, Item } from '../core/types'

/**
 * Something that the architect keeps for every project: a finish, an object of the library with its own size and colour, or the style of the drawings.
 * The server checks each of them: see server/account/library.ts.
 */
export type Mine = { id: Id; name: string } & (
  | { kind: 'finish'; finish: Pick<Finish, 'pattern' | 'colour'> }
  | { kind: 'item'; item: Pick<Item, 'model' | 'variant' | 'colour' | 'scale'> }
  | { kind: 'style'; style: DrawingStyle }
)
