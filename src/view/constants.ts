/** Choices of display. None of them describes the building. Lengths in metres, angles in degrees, times in milliseconds. */

/** Vertical field of view. A narrow one keeps façades nearly flat, a wide one is needed inside. */
export const FIELD = { maquette: 30, facade: 14, street: 38, visit: 62 }

/** The part of the picture that a framed building fills. */
export const FILL = 0.86

export const VIEW_TIME = 900
export const ENTER_TIME = 1700
export const STOREY_TIME = 700

/** How high the ground is shown while nothing says it. */
export { SHOWN as GROUND } from '../ground/constants'

export const EYE_HEIGHT = 1.62
export const VISITOR = {
  radius: 0.2,
  /** Up to this height an obstacle is a step, not a wall. */
  step: 0.32,
  /** From there to the knee only the legs can bump into something. */
  knee: 0.7,
  legs: 0.08,
  /** Above the eyes. */
  head: 0.1,
  speed: 2.1,
  turn: 95,
  /** How far from the building one can walk: enough to see it whole, and never lost. */
  roam: 40,
}

/** The camera never comes nearer to a surface than this, nor lower above the ground. */
export const CLEARANCE = 0.35
/** When the storeys are drawn apart, those in the earth have come out of it once there is this much room between two of them. */
export const CLEAR_OF_EARTH = 1
export const LOWEST = 0.45

export const TAP = { move: 8, time: 450, twice: 350, apart: 32 }

export const ACCENT = '#1f7a5c'
/** Part of this colour on each face of what is selected. Low, because its own finish is being chosen. */
export const SELECTED_TINT = 0.09
export const INCOMPLETE = '#d9822b'
export const CUT_TONE = '#2b2c2e'
export const CUT_ITEM_TONE = '#77797a'
export const NEUTRAL = '#e4e0d8'
/** The storeys below an isolated one are pale, so that they carry it without competing with it. */
export const MUTED = 0.72
export const MUTED_COLOUR = '#f3f1ec'
export const GROUND_COLOUR = '#cbc8c2'
/** The ground outside what the architect drew of it: paler, as it is only carried on. */
export const BEYOND_COLOUR = '#d6d4cf'
export const SOIL_COLOUR = '#a89a86'
export const SOIL_CUT_TONE = '#c8bdab'
export const INK = '#23262a'
export const PAPER = '#fffefb'
/** What is written in a picture. */
export const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", system-ui, "Helvetica Neue", Arial, sans-serif'
export const GLASS_TINT = '#c7dbe0'

/**
 * Widths in CSS pixels. A line is drawn `nearer` to the eye than what it borders, as a part of the distance. The lines of a lining need more:
 * nothing moves its faces back.
 */
export const LINE = { width: 0.75, strength: 0.5, selected: 2.4, nearer: 0.00005, nearerOnLining: 0.0006 }
