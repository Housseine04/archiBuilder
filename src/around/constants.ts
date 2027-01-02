/** Choices of the surroundings. None of them describes the building or a neighbour. Lengths in metres. */

/** How far around the building the maps are asked. */
export const RADIUS = 300
/** The relief is asked a little further, so that it goes on under the edge. */
export const MARGIN = 30
/** Distance between two heights of the relief. */
export const RELIEF_STEP = 5
/** Points nearer to a straight line than this are left out of an outline. */
export const STRAIGHT = 0.04
/** An outline is kept to the centimetre. */
export const PER_METRE = 100
/** Streets that the map only gives as a line are drawn this wide. The legend says so. */
export const STREET_WIDTHS: Record<string, number> = {
  motorway: 14, trunk: 12, primary: 10, secondary: 9, tertiary: 8, residential: 6.5, living_street: 5.5, unclassified: 6, service: 4, pedestrian: 5,
  cycleway: 2, footway: 1.8, path: 1.5, track: 2.5,
}
/** Of the file of an extract. The server knows it by its first bytes. */
export const EXTRACT_TYPE = 'application/vnd.archibuilder.surroundings'
/** The name of the source of the relief in the file of an extract. */
export const RELIEF_SOURCE = 'mapterhorn'
