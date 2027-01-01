/** Display and gesture choices of the surroundings. None of them says anything about the building or its neighbours. */

/** Colours of the ground on the plans, lighter than in the model. */
export const GROUND = { green: '#dfe4d3', water: '#cfdfe3', street: '#e6e2d9', pavement: '#f5f2ea' }

/** The pin of the plan, in pixels. */
export const PIN = { height: 26, radius: 7 }

/** Where the plan begins when nothing is known of the place: the whole of Belgium. */
export const FIRST_LOOK = { at: { latitude: 50.55, longitude: 4.6 }, zoom: 7.6 }
/** Around a place that is known, a few streets. */
export const NEAR_LOOK = 16

/** The handle that turns the building: how far it stands from it, and its size, in pixels. */
export const HANDLE = { away: 44, radius: 11 }

/** A side shows a handle of its own when it is at least this long on the screen, in pixels: on a shorter one it would touch those of the corners. */
export const SIDE_HANDLE = 28

/** What holds the hand on the plan of the site reaches no further than this, in metres: the maps are not more precise. */
export const MAGNET = 1

/** A tree without a width of its own on the plan of the site, in metres. */
export const TREE = 2

/** Turning stops parallel to a wall nearer than this, in metres, when less than this is missing, in degrees. */
export const ALIGN = { near: 25, angle: 1.5, shortest: 4 }

/** A gesture gives whole centimetres and tenths of a degree. */
export const ROUND = { length: 0.01, angle: 0.1 }

/** What the plan of the site shows at first around the building, in metres. */
export const SITE_LOOK = 45
