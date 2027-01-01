import type { jsPDF } from 'jspdf'
import type { Id } from '../core/types'
import type { Font } from './look'
import type { Format } from './sheets'

/** Position on the paper in millimetres, from the bottom left corner of the drawing. */
export type Spot = readonly [x: number, y: number]

/** What a mark stands for. Its pen, colour and layer in the exported file follow from it. */
export type Ink =
  | 'person' | 'cut' | 'cut-fill' | 'insulation' | 'edge' | 'far-edge' | 'hidden' | 'above' | 'opening' | 'furniture'
  | 'finish' | 'dimension' | 'level' | 'text' | 'mark' | 'proposed' | 'incomplete' | 'frame'

export type Mark =
  | { kind: 'line'; ink: Ink; points: Spot[]; closed: boolean; colour?: string }
  /** A filled shape: the first ring is the outside, the others are holes. */
  | { kind: 'area'; ink: Ink; rings: Spot[][]; colour?: string; pattern?: string }
  | { kind: 'arc'; ink: Ink; centre: Spot; radius: number; from: number; to: number }
  | { kind: 'text'; ink: Ink; at: Spot; text: string; size: number; align: 'left' | 'centre' | 'right'; turned?: number; strong?: boolean; font?: Font | undefined }

/** A drawing at its exact scale, before it is placed on a sheet. */
export interface Drawing {
  id: `plan:${Id}` | 'roof-plan' | `section:${Id}` | `elevation:${Id}`
  title: string
  /** 50 means 1:50. */
  scale: number
  width: number
  height: number
  marks: Mark[]
  /** Paper position of the project origin, so that places can be found again: x is the horizontal axis of the view. */
  origin: Spot
  /** In French: unanswered questions and unknown values that concern this drawing, each in full. */
  notes: string[]
  /** What its sheet prints of them. Absent: the notes as they are. */
  printed?: Note[]
}

/** A line of the title block about what is still open. */
export interface Note {
  text: string
  /**
   * `open`: questions, and parts that do not fit where they are. `left-out`: parts that miss a value. `proposed`: values to confirm.
   * `summary`: all of it in one line, on a version to be shown.
   */
  about: 'open' | 'left-out' | 'proposed' | 'summary'
  /** How many of them it stands for. */
  count: number
}

/** A drawing that cannot be made yet, with what the architect has to give first. */
export interface NotYet {
  id: Drawing['id']
  title: string
  missing: string[]
}

/** A drawing larger than its sheet: here it is alone. Nothing is missing in the building, and another format, scale or size of texts is enough. */
export interface TooLarge extends NotYet {
  tooLarge: { format: Format; page: Page }
}

/** One printed page: frame, title block, north arrow, scale bar and the drawings placed on it. */
export interface Page {
  title: string
  width: number
  height: number
  marks: Mark[]
  /** Factor on the widths of the pens. */
  lines?: number
  logo?: Logo
  /** Draws in the PDF what is not made of marks. */
  paint?(pdf: jsPDF): void
}

/** A picture in the title block: a PNG as a data address. `at` is its bottom left corner. */
export interface Logo {
  address: string
  at: Spot
  width: number
  height: number
}

/** A page with a 3D view, for the PDF only. `at` is the bottom left corner of the picture. */
export interface PicturePage extends Page {
  picture: { jpeg: Uint8Array; at: Spot; width: number; height: number }
}
