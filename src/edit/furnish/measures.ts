/**
 * How furniture is laid out, in metres. These are habits of the drawing board, not values of the building:
 * sizes of furniture come from the library, and everything else from the project.
 */

/** Between an item and the wall, or the railing, that it stands against. */
export const GAP = { wall: 0.02, outside: 0.1, chair: 0.03 }

export const PASSAGE = {
  /** The narrowest place where one walks. */
  least: 0.6,
  /** In an entrance or on a landing. */
  hall: 0.9,
  /** What is asked for where one stands, so that a passage is found in it whatever its direction. */
  step: 0.65,
  /** Kept free in front of a door. */
  wide: 0.7,
  /** In front of a kitchen run. */
  kitchen: 0.95,
  /** Nothing that can be avoided stands this far in front of a door. */
  sight: 1.8,
}

/** What stands this close to a window hides it. */
export const WINDOW_AIR = 0.35

/** A piece may stand this far from an uneven or curved wall. */
export const UNEVEN = 0.25
