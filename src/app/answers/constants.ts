/** Sizes of the screens and of their pictures. Nothing here belongs to a building. */

/** From this width, in pixels, there is room for two columns, and from this height for a list beside the question. */
const [WIDE, TALL] = [760, 700]
/** Under this height, in pixels, the panel is that of a phone. */
const SHORT = 560

export interface Room {
  /** The list stays beside the question. */
  hasList: boolean
  /** The picture stands beside the choices, and not above them. */
  isLow: boolean
  /** How high the picture is, in pixels: what one chooses stays in sight with it. */
  picture: number
}

export function roomIn(width: number, height: number): Room {
  const [hasList, isLow] = [width >= WIDE && height >= TALL, width >= WIDE && height < TALL]
  const within = (wanted: number) => Math.round(Math.min(Math.max(wanted, 132), 320))
  return { hasList, isLow, picture: isLow ? within(height - 290) : hasList ? within(height * 0.27) : height < SHORT ? 132 : 196 }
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
