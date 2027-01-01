import { lengthOf } from './geometry'
import { pointAt } from './path'
import { encloses } from './solids'
import { arrivesOn } from './stairs'
import { SPLIT } from './storeys'
import type { Path, Project, Slab, Stair, Storey } from './types'
import { heightOf } from './values'

/** Parts of the length of a stair where a hole over it is looked for. */
const SAMPLES = [0.1, 0.3, 0.5, 0.7, 0.9]

/**
 * The holes of these floors of a storey that belong to a stair of another one: where it arrives, and where it goes up under a floor
 * without ending there, such as the stair that serves the other half of a split level.
 */
export function wellsOver(project: Project, stair: Stair, storey: Storey, slabs: readonly Slab[]): Path[] {
  if (stair.storey === storey.id) return []
  const isArriving = arrivesOn(project, stair, storey)
  const [low, high] = [heightOf(project, stair.from) ?? Number.NaN, heightOf(project, stair.to) ?? Number.NaN]
  const rises = ({ top }: Slab) => {
    const floor = heightOf(project, top) ?? Number.NaN
    return low < floor && floor < high + SPLIT
  }
  return slabs.flatMap((slab) => (slab.holes.length > 0 && (isArriving || rises(slab)) ? slab.holes.filter((hole) => isOver(hole, stair)) : []))
}

const isOver = (hole: Path, { path }: Stair) => SAMPLES.some((t) => encloses(hole, pointAt(path, lengthOf(path) * t).at))
