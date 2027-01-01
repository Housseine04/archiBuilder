/**
 * Sizes that only make the 3D readable, in metres. The project does not give them, so they say nothing about the
 * building: they are never shown as a figure and never answer a question.
 */

export const FRAME = {
  /** Seen from the front, around and between the panels. */
  width: 0.05,
  depth: 0.07,
  /** The thin edge that hides the insulation and the cavity around the frame. */
  lining: 0.012,
  glass: 0.024,
}

export const DOOR = {
  /** Seen from the front. */
  frame: 0.045,
  /** How far the frame stands out of an internal wall. */
  proud: 0.008,
  leaf: 0.04,
  /** From the face of the frame to the leaf. */
  recess: 0.012,
  glass: 0.012,
  /** Between two leaves. */
  gap: 0.004,
}

/** Thickness of the linings, less than what a door frame stands out, and enough to hide the surface behind from far away. */
export const SKIN = 0.003

/** It shows on which side a door opens. */
export const HANDLE = { above: 1.05, fromEdge: 0.05, length: 0.13, proud: 0.045, height: 0.02, colour: '#8c8f92' }

export const RAILING = {
  /** The handrail, and the foot that holds the glass. */
  rail: { width: 0.05, height: 0.02 },
  foot: { width: 0.05, height: 0.08 },
  post: 0.03,
  bar: 0.012,
  /** Largest clear width between two bars, and from the floor to the lower rail. */
  gap: 0.1,
  /** Largest distance between two posts. */
  bay: 1.5,
  glass: 0.018,
  solid: 0.06,
  /** A railing that follows a stair is over its steps as far as this outside of them: it can be fixed on their side. */
  beside: 0.1,
}

/** The steps and the landings of a stair whose thickness is unknown. */
export const SHEET = 0.01
