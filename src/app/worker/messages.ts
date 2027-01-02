import type { Extract } from '../../around/types'
import type { Finish, Id, Point, Project } from '../../core/types'
import type { Drawing, NotYet } from '../../draw'
import type { Land } from '../../ground/types'
import type { Texture } from '../../library'
import type { Shape } from '../../shapes'
import type { CroquisAsks, CroquisOrder } from './croquis'

/** A drawing on its sheet, ready to be shown or exported. */
export interface Sheet {
  id: Drawing['id']
  title: string
  scale: number
  /** In millimetres. */
  width: number
  height: number
  svg: string
  notes: string[]
}

/** A drawing larger than its sheet: it can be seen, and is never exported. */
export interface Unfit extends NotYet {
  tooLarge: { format: string; sheet: Sheet }
}

/** The plan of a storey without texts, to show where the visitor is. */
export interface StoreyMap {
  width: number
  height: number
  /** Place of the origin of the project, from the top left corner. One metre is one unit. */
  origin: Point
  /** Paths of an SVG: what is cut, and thin lines. */
  solid: string
  lines: string
}

/** A 3D view for a page of the PDF. */
export interface Picture {
  title: string
  image: Blob
}

/** What can be asked to the worker, and what it answers. */
export interface Asks extends CroquisAsks {
  texture: { ask: { finish: Pick<Finish, 'pattern' | 'colour'>; pixels: number }; answer: Texture }
  sheet: { ask: { id: Drawing['id'] }; answer: Sheet | NotYet | Unfit }
  map: { ask: { storey: Id }; answer: StoreyMap | null }
  /** `left` are the drawings that cannot be made yet. The PDF is null when no page is left. */
  pdf: { ask: { drawings: Drawing['id'][]; pictures: Picture[]; croquis?: CroquisOrder }; answer: { pdf: Uint8Array | null; left: NotYet[] } }
}

export type About = keyof Asks

export type AskMessage = { [K in About]: { kind: 'ask'; number: number; about: K; what: Asks[K]['ask'] } }[About]

/** The heights of the ground in the maps of the surroundings. */
export type MapHeights = Pick<Extract, 'id' | 'relief'>

export type ToWorker =
  /** `isLooking`: nothing is exported from this page, so what a file is made with is not loaded ahead. */
  | { kind: 'project'; project: Project; isLooking: boolean }
  /** Kept until the next one. Null without surroundings. */
  | { kind: 'heights'; heights: MapHeights | null }
  | AskMessage

export type FromWorker =
  | { kind: 'shapes'; shapes: Map<Id, Shape | null> }
  /** Only when the ground is another one. Null: a flat one is enough. */
  | { kind: 'land'; land: Land | null }
  | { kind: 'answer'; number: number; answer: unknown }
  | { kind: 'failed'; number: number | null; reason: string }
  /** A file that the calculation needs did not come. Only another worker asks for it again. */
  | { kind: 'missing' }
