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

/** Turning stops parallel to a wall nearer than this, in metres, when less than this is missing, in degrees. */
export const ALIGN = { near: 25, angle: 1.5, shortest: 4 }

/** A gesture gives whole centimetres and tenths of a degree. */
export const ROUND = { length: 0.01, angle: 0.1 }

/** What the plan of the site shows at first around the building, in metres. */
export const SITE_LOOK = 45
