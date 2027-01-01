import type { Id, Point } from '../../../core/types'

export interface Size {
  width: number
  height: number
}

/** Something that is drawn, in metres, in plan or seen from the side. */
export interface Shape {
  /** What is cut. */
  solid: Point[][]
  /** Openings in what is cut. */
  gaps: Point[][]
  lines: Point[][]
  /** An opening goes away with this wall, and is not shown twice. */
  holder?: Id
}

export type Shapes = ReadonlyMap<Id, Shape>

/** A figure between two places. Its `feet` go to what it measures when it stands beside it. */
export interface Dim {
  from: Point
  to: Point
  text: string
  feet: Array<readonly [Point, Point]>
  /** A figure that is only there to be compared. */
  isQuiet?: boolean
}

/** Something that goes somewhere, with how far. The arrow has one length, so that a centimetre is seen as well as a metre. */
export interface Arrow {
  at: Point
  /** A direction of length 1 on the screen. */
  towards: Point
  text: string
}

export interface Name {
  at: Point
  text: string
  anchor: 'start' | 'middle' | 'end'
  /** `light` is written on what is cut. */
  tone: 'quiet' | 'new' | 'light' | 'figure'
}

/** A small drawing, in pixels. The parts of a path are those of an SVG. */
export interface Picture extends Size {
  still: string
  gaps: string
  lines: string
  /** What the question is about, while nothing moves. */
  asked: string
  /** Where something was, and where it goes. */
  was: string
  now: string
  newLines: string
  /** A difference between two figures. */
  apart: string
  dims: Dim[]
  arrows: Arrow[]
  names: Name[]
}

export const blank = ({ width, height }: Size): Picture =>
  ({ width, height, still: '', gaps: '', lines: '', asked: '', was: '', now: '', newLines: '', apart: '', dims: [], arrows: [], names: [] })
