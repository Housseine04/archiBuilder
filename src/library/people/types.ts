import type { Id, Item, Point } from '../../core/types'
import type { Polygon } from '../../plan/polygon'
import type { Size } from '../model'
import type { Model } from '../types'

/**
 * The people of the library: scale figures, placed and kept like furniture. At 0 degrees a person looks towards -y.
 * A person is an `Item`, and nothing more: the model is the posture, `colour` is the first garment, and the variant says the rest,
 * as written by `variantOf`. A build on its own is a variant too: what it does not say is the usual look of that build.
 */
export interface Person extends Omit<Model, 'group'> {
  group: 'Personnes'
  /** The builds. */
  variants: Array<{ id: string; name: string }>
  look(variant?: string): Look
  /** What it wears, in the usual colours or in those of the variant. */
  clothes(variant?: string): Garment[]
  /** The room that it takes, the same whatever its hair. */
  sizeOf(variant?: string): Size
  /** Seen from far away by someone who looks towards `ahead`, in the axes of the person. */
  silhouette(variant: string | undefined, ahead: Point): Silhouette
  /** For a figure made for a seat. */
  sits: Sitting | null
  /** Its back goes against a wall. */
  isAgainstWall: boolean
}

/** What a variant says. */
export interface Look {
  build: string
  skin: Skin
  cut: Cut
  tone: Tone
  /** The colours of the other garments, when they are not the usual ones. The first garment has the colour of the item. */
  second?: string | undefined
  third?: string | undefined
}

export type Skin = '1' | '2' | '3' | '4' | '5'
export type Cut = 'short' | 'bob' | 'long' | 'bun' | 'curly' | 'shaved'
export type Tone = 'black' | 'brown' | 'auburn' | 'blond' | 'grey' | 'white'

export type Part = 'first' | 'second' | 'third'

export interface Garment {
  part: Part
  /** In French. */
  name: string
  colour: string
}

/** Flat shapes: u to the right of the picture from the place of the person, v up from the floor. */
export type Silhouette = Polygon[]

export interface Sitting {
  /** `table` needs a table in front of its chair. */
  on: 'chair' | 'sofa' | 'table'
  /** Height of the seat that the figure is made for. */
  height: number
  /** Where the hips are from the place of the person, how far its back is behind them and its calves in front of them. */
  fit(variant?: string): { hips: number; behind: number; calves: number }
}

/** A place on a seat of the library, in the axes of the seat. */
export interface Seat {
  on: 'chair' | 'sofa'
  x: number
  /** The edge under the knees, and the face of the backrest. */
  front: number
  back: number
  height: number
}

/** What the architect chooses, and what is kept in his own library. */
export type PersonChoice = Pick<Item, 'model' | 'variant' | 'colour'>

/** A seated person in its place. */
export type Seated = Pick<Item, 'at' | 'rotation'> & { seat: Id }
