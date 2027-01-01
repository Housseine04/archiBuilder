/** Display and gesture choices. None of them is a size of the land, and none answers a question. */

/** A line or a ramp shorter than this is a slip of the hand, in metres. */
export const SHORTEST = 0.2

/** A side of a yard this close to the outside of the building lies along it, in metres. */
export const SIDE = 0.02

/** The differences of height between two contour lines, and the most lines that stay easy to read. */
export const CONTOURS = { steps: [0.1, 0.25, 0.5, 1, 2.5, 5, 10, 25], most: 12, strong: 5 }

/** Signs on paper, in millimetres. */
export const SIGN = {
  cross: 1.1, post: 0.7, triangle: 1.7, text: 2.3, small: 1.9, air: 0.9,
  /** Between two ticks of a slope, and the part of the slope that the short ones cover. */
  ticks: 2.2, short: 0.45,
  arrow: 2.2,
  /** Nothing is written along a line that is not this long. */
  written: 16,
}

/** In metres. Two heights closer than this are the same. */
export const SAME = 1e-6
