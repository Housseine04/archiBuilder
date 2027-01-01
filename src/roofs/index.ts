/**
 * Sloped roofs: their planes, their lines, their volumes, and where their underside is. `roofOf` gives all of it for a roof of the
 * project; the other functions answer a question about a built one.
 */
export { areaUnder, type AreaUnder } from './area'
export { makeRoof, roofOf, type ProjectRoof } from './shape'
export { heightOn } from './slopes'
export type { BuiltRoof, Dormer, Plane, RoofLine, Spot, Surface, WindowHole } from './types'
export { aboveCeiling, belowCeiling, heightAt, heightsAlong, lowerThan, type Stretch } from './under'
