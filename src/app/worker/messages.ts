import type { Finish, Id, OutputId, Point, Project } from '../../core/types'
import type { Drawing, NotYet } from '../../draw'
import type { Texture } from '../../library'
import type { Shape } from '../../shapes'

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
export interface Asks {
  texture: { ask: { finish: Pick<Finish, 'pattern' | 'colour'>; pixels: number }; answer: Texture }
  sheet: { ask: { id: Drawing['id'] }; answer: Sheet | NotYet }
  map: { ask: { storey: Id }; answer: StoreyMap | null }
  /** `left` are the drawings that cannot be made yet. The PDF is null when no page is left. */
  pdf: { ask: { drawings: Drawing['id'][]; pictures: Picture[] }; answer: { pdf: Uint8Array | null; left: NotYet[] } }
}

export type About = keyof Asks

export type AskMessage = { [K in About]: { kind: 'ask'; number: number; about: K; what: Asks[K]['ask'] } }[About]

export type ToWorker =
  /** `changed` is null when everything has to be made again. */
  | { kind: 'project'; project: Project; changed: OutputId[] | null }
  | AskMessage

export type FromWorker =
  | { kind: 'shapes'; shapes: Map<Id, Shape | null> }
  | { kind: 'answer'; number: number; answer: unknown }
  | { kind: 'failed'; number: number | null; reason: string }
