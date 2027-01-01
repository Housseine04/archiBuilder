import type { Id, Sheet } from '../core/types'

/**
 * The architect's own drawings: how a photo, a scan or a page of a PDF becomes a straight picture, and how this picture lies in the building.
 * The project only holds what was decided (`Sheet`). The files are kept beside it (`SheetFiles`), and the straight picture can always be made again.
 */

/** In pixels from the top left corner of a picture, y going down. */
export type Spot = readonly [x: number, y: number]

export interface Size {
  width: number
  height: number
}

/** What of the original a sheet shows: its page, its four corners as it is read, and whether its light is evened. */
export type Source = NonNullable<Sheet['source']>
export type Corners = Source['corners']

/** How a straight picture lies in what it shows. */
export type Placed = NonNullable<Sheet['placed']>

/** Why the figures of a sheet may be hard to read. */
export interface Advice {
  kind: 'small' | 'blurred'
  /** In French, ready to display: the reason, then what to do. */
  text: string
}

// ---------------------------------------------------------------- the darkroom: everything that is slow, outside the display

/** What is known of a file, or of one of its pages, before it is straightened. */
export interface Look {
  /** Size of the original, in the units of `Corners`. */
  size: Size
  /** The sheet found in a photo. Null when the whole picture is the sheet, or when it was not found. */
  found: Corners | null
  /** A page of a PDF is always sharp. */
  isVector: boolean
  advice: Advice[]
  /** The original, small enough to be shown at once. */
  preview: Blob
}

export interface Straight {
  size: Size
  picture: Blob
  /** The same, for a list. */
  small: Blob
}

/** A part of the straight picture, in its pixels. */
export interface Part {
  left: number
  top: number
  width: number
  height: number
}

/** Works on one picture at a time. Every failure is an error whose message is in French, ready to display. */
export interface Darkroom {
  pages(file: Blob): Promise<number>
  look(file: Blob, page: number): Promise<Look>
  /** The whole sheet, upright, within a number of pixels. */
  straighten(file: Blob, source: Source, most: number): Promise<Straight>
  /** A part of it, read again in the original: sharper than the straight picture when the original has more to show. */
  sharpen(file: Blob, source: Source, whole: Size, part: Part, scale: number): Promise<ImageBitmap>
  dispose(): void
}

// ---------------------------------------------------------------- the files

/** What is kept beside the project for one sheet. */
export interface SheetFile {
  /** As it was given, never changed. The pages of a PDF share it. */
  original: Blob
  name: string
  /** The straight picture that goes with `source`, and a small one for lists. */
  source: Source
  straight: Blob
  small: Blob
}

/** On this device for now, online later. */
export interface SheetFiles {
  put(project: Id, sheet: Id, file: SheetFile): Promise<void>
  get(project: Id, sheet: Id): Promise<SheetFile | null>
  remove(project: Id, sheet: Id): Promise<void>
  /** The sheets that have files here. */
  list(project: Id): Promise<Id[]>
}
