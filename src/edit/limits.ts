/**
 * Display and gesture choices, in metres unless said otherwise. None of them is a size of the building:
 * they are never written in the project and never answer a question.
 */

/** What is shorter than this is a slip of the hand and not a wall. */
export const SHORTEST_WALL = 0.1
/** A section line shorter than this is a slip of the hand. */
export const SHORTEST_SECTION = 0.5
/** Ends this close are joined, as in the plan. */
export const JOINED = 0.01
/** Without help from the board, a point still keeps to the millimetre. */
export const FINEST = 0.001

/** Lengths keep to whole steps: large ones when the hand covers more than `from`, small ones when zoomed in. */
export const STEP = { from: 0.08, large: 0.05, small: 0.01 }

export const ANGLE = {
  /** In degrees. */
  step: 15,
  /** A line further than this from a known angle stays as it is drawn, in degrees. */
  widest: 5,
  /** Walls this close to the hand or to the last point give their angle. */
  nearby: 2,
}

/** The middle of a wall and the alignments hold the hand less than an end does: parts of its reach. */
export const HOLD = { middle: 0.6, alignment: 0.6 }

/** Beside a line that is being drawn, a new line starts when the hand slides this many times its reach. */
export const NEW_STROKE = 4

/** An item this close to a wall goes with its back against it. */
export const BACKED = 0.25

/** A stair that ends this close to the edge of a floor leads there. */
export const ARRIVAL = 0.3

/** Someone this close to a seat sits down on it. */
export const SEATED = 0.35

/** How far a copy stands from what it copies, so that both are seen. */
export const COPY = 0.5

/** Beyond this many corners, a selection that moves keeps to whole steps only. */
export const MOST_CORNERS = 24

/** A hand that moves less than this, in parts of its reach, only touches. */
export const STILL = 0.5

/** Beyond this many sides, the lengths of what is selected would hide the plan. */
export const MOST_SIDES = 4

/** Beyond this many walls, those that change are shown without the cuts at their ends, so that the hand is followed. */
export const MOST_JOINED = 8

/** Marks drawn on the plan. `bend` is how far from a wall the hand takes it to curve it: clear of the middle that moves it aside. */
export const MARK = { name: 0.15, handle: 0.35, arrow: 0.4, bend: 0.6 }

/** The furthest wall whose distance to an item is written. */
export const FAR = 8

/** Beyond this, the wall on the other side of a place says nothing of where a wall stands. */
export const FACING = 30
