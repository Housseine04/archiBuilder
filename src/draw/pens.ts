import type { Ink } from './types'

/** How a mark is drawn on paper. Widths and dashes in millimetres. */
export interface Pen {
  width: number
  colour: string
  dash?: readonly number[]
  /** For filled shapes that do not bring their own colour. */
  fill?: string
}

/** Drawing conventions, not building data. The order is the order of drawing: the last ones are on top. */
export const PENS: Record<Ink, Pen> = {
  finish: { width: 0.09, colour: '#b3aca2', fill: '#f1efea' },
  person: { width: 0, colour: '#d9cfbf' },
  'cut-fill': { width: 0, colour: '#3d3d3d', fill: '#5a5a5a' },
  insulation: { width: 0.1, colour: '#8a8a8a' },
  furniture: { width: 0.1, colour: '#9b9b9b' },
  'far-edge': { width: 0.1, colour: '#6e6e6e' },
  hidden: { width: 0.13, colour: '#6e6e6e', dash: [1.2, 0.8] },
  above: { width: 0.13, colour: '#6e6e6e', dash: [2.4, 1.1] },
  edge: { width: 0.18, colour: '#2b2b2b' },
  opening: { width: 0.18, colour: '#2b2b2b', fill: '#ffffff' },
  cut: { width: 0.5, colour: '#111111' },
  dimension: { width: 0.1, colour: '#4a4a4a' },
  level: { width: 0.13, colour: '#2b2b2b', fill: '#2b2b2b' },
  mark: { width: 0.35, colour: '#111111', fill: '#111111' },
  text: { width: 0.1, colour: '#1a1a1a' },
  /** What is read or measured and not confirmed yet: much quieter than what is missing, because a real project is full of it. */
  proposed: { width: 0.13, colour: '#96733f' },
  incomplete: { width: 0.25, colour: '#c2410c', dash: [1.6, 1] },
  frame: { width: 0.25, colour: '#111111' },
}

export const INKS = Object.keys(PENS) as Ink[]

/** Finer grey lines break up in print: a dot of a usual printer is 0.04 mm wide. */
const THINNEST = 0.1

/** The pen of an ink on a page whose lines are wider or finer. */
export function penOf(ink: Ink, lines = 1): Pen {
  const pen = PENS[ink]
  return lines === 1 || pen.width === 0 ? pen : { ...pen, width: Math.max(Math.min(pen.width, THINNEST), Math.round(pen.width * lines * 1000) / 1000) }
}

/** Heights of the letters' body, in millimetres. */
export const TEXT = { room: 3.5, area: 2.9, dimension: 2.5, level: 2.6, label: 2.1, mark: 4.2 } as const
