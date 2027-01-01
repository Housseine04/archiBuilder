import type { Pen } from '../../draw/pens'
import type { Ink } from '../../draw/types'
import type { Tip } from './hands'

/** Display and gesture choices of the drawing board. None of them says anything about the building. */

/** What counts as touching, in pixels around the tip. */
export const REACH: Record<Tip, number> = { pen: 12, mouse: 10, finger: 22 }

/** In milliseconds and pixels. */
export const PALM = {
  /** A palm that landed this long before the Pencil has moved the plan by mistake. */
  before: 600,
  /** A touch this soon after the Pencil was seen belongs to the hand that holds it. */
  after: 350,
  /** No finger leaves a wider mark. */
  width: 100,
}
/** Two fingers that rest on the glass do not move the plan by trembling, in pixels. */
export const STEADY = 3

/** A hand that stays this long within this distance points at something, in milliseconds and pixels. */
export const RESTED = { time: 200, within: 6 }

/** Pixels for one metre. */
export const SCALE = { far: 2, close: 4000 }
export const ZOOM_STEP = 1.5
/** One press of an arrow when nothing is selected, in pixels. */
export const SLIDE = 80
/** In metres. */
export const NUDGE = { usual: 0.01, large: 0.1 }
/** Degrees of one press of « Tourner ». */
export const TURN = 90

/** White space around the whole plan, in pixels. */
export const EDGE = 56
<<<<<<< ours
/** The same at the right of a wide plan, where the storeys and the zoom stand over it. */
export const BESIDE = 104
=======
/** Above and under it, in pixels: the bars that stand at the foot do not cover it. */
export const FOOT = 72
>>>>>>> theirs
/** What an empty storey shows, in metres. */
export const EMPTY = 16

/** The colours of app.css, for a canvas. */
export const COLOUR = {
  sheet: '#fffefb', ink: '#1c1d1b', quiet: '#5e5f59', rule: '#dcd8ce', accent: '#1f5a47', refused: '#9a3412', incomplete: '#c2410c',
  waiting: '#fbeadf', below: '#e9e5da', grid: '#e4e0d5',
}
export const FONT = "'Helvetica Neue', Helvetica, Arial, 'Liberation Sans', sans-serif"

/** Pens of the plan on the screen. Widths and dashes in pixels: they stay the same at any zoom. */
export const PENS: Record<Ink, Pen> = {
  finish: { width: 0.6, colour: '#cfcabd', fill: '#f4f1e9' },
  person: { width: 0, colour: '#d9cfbf' },
  furniture: { width: 0.8, colour: '#a7a396' },
  'cut-fill': { width: 0, colour: '#4b4c48', fill: '#4b4c48' },
  insulation: { width: 0.5, colour: '#8d8b83' },
  'far-edge': { width: 0.7, colour: '#6b6b64' },
  hidden: { width: 0.8, colour: '#8b8a81', dash: [5, 4] },
  above: { width: 0.8, colour: '#8b8a81', dash: [9, 4] },
  edge: { width: 1, colour: '#33342f' },
  opening: { width: 1, colour: '#1c1d1b', fill: '#fffefb' },
  cut: { width: 1.6, colour: '#1c1d1b' },
  dimension: { width: 0.6, colour: '#5e5f59' },
  level: { width: 0.8, colour: '#33342f', fill: '#33342f' },
  mark: { width: 1.2, colour: '#1f5a47', fill: '#1f5a47' },
  text: { width: 0.6, colour: '#1c1d1b' },
  proposed: { width: 0.8, colour: '#96733f' },
  incomplete: { width: 1.5, colour: '#c2410c', dash: [7, 4] },
  /** What the tool in hand makes, over everything else. */
  frame: { width: 1.6, colour: '#1f5a47', dash: [10, 5] },
}
