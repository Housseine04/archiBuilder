/** Choices of drawing. None of them describes the land or the building. Lengths in metres. */

/** Largest gap between a curve and the straight parts that replace it. */
export const ARC_GAP = 0.005
/** How far the ground is drawn below the lowest thing in it. */
export const UNDER = 1
/** Just in front of a face. */
export const BESIDE = 0.005
/** Half the width of the step between two flat areas that touch. Drawn, it is thinner than a line. */
export const STEP = 0.001
/** How far the ground goes on outside what is drawn of it. Further away it has melted into the horizon. */
export const FAR = 400
/** The building takes this much more of the ground than its own place, or rounding would leave thin sheets of earth against it. */
export const SNUG = 0.001
/** While nothing says how high the ground is, it is shown just below level 0,00, so that it does not flicker through the ground floor. */
export const SHOWN = -0.03
/** A floor that ends less than this before the walls around it was meant to touch them. */
export const NARROW = 0.1
