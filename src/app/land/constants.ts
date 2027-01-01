/** Display choices of the land. None of them is a size of the building or of its ground. */

/** What the small section shows on both sides, in metres and as a part of its width, and how far its earth goes down. */
export const PROFILE = {
  aside: 3, part: 0.22, deep: 50,
  /** A wall that is cut over more than this is cut along its length. The section then goes beside the middle, by these parts of the size. */
  along: 1.5, beside: [0, 0.08, -0.08, 0.16, -0.16, 0.24, -0.24],
}

/** The small section on the screen, in pixels, and the room over and under what it shows. */
export const SECTION = { width: 300, high: 160, head: 22, foot: 24 }

/** The plan goes back to the land with this much around it, in metres. Before it is drawn, its room is this many times the building on each side. */
export const AROUND = { land: 2, building: 0.9 }

/** Millimetres of a paper drawing for the pixels of the screen. */
export const PIXELS = 96 / 25.4
/** The signs of the land are made again when the scale has changed by this much. */
export const FINER = 1.25
