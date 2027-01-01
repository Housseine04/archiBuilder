/** Sizes of the screens and of their pictures. Nothing here belongs to a building. */

/** From this width, in pixels, the list stays beside the question. */
export const WIDE = 760
/** Under this height, in pixels, the panel is that of a phone. */
const SHORT = 560

/** How high the picture is, in pixels, in a screen of some height: what one chooses stays in sight under it. */
export function pictureHeight(isWide: boolean, height: number): number {
  if (isWide) return Math.round(Math.min(Math.max(height * 0.27, 180), 320))
  return height < SHORT ? 132 : 196
}

/** With no more questions than this, all the places of a part of the list are open. */
export const FEW = 14
/** Ways to build one value that are shown before « Voir les autres ». */
export const WAYS = 4

/** A figure is looked at once the hand has stopped typing for this time, in milliseconds. */
export const TYPING = 220

/** What a picture shows at least, in metres, and the space that it leaves around what is measured, as a part of it. */
export const FRAME = { plan: 3.2, upright: 2.4, edge: 0.28 }
/** Distances in the picture, in pixels. */
export const PAPER = { dim: 26, arrow: 30, aside: 24, label: 15, text: 60, letter: 7.5, names: 84 }
