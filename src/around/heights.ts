import type { Surroundings, Value } from '../core/types'
import { find, known } from '../core/values'
import type { Extract, HeightFrom, Neighbour, Tree } from './types'

/** From the ground. `bottom` is above zero for what stands over a passage. */
export interface Standing {
  from: HeightFrom
  top: number
  bottom: number
}

const UNKNOWN: Standing = { from: 'unknown', top: 0, bottom: 0 }

/**
 * How high a neighbour stands: what the architect corrected, what the map gives, its storeys at the height that the architect gave
 * for one, then the height chosen for all the others. Without any of these, it stays unknown.
 */
export function standingOf({ id, height, storeys, under, volume }: Neighbour, { heights, corrections }: Surroundings): Standing {
  const correction = find(corrections, id)
  const storey = known(heights.storey)
  const bottom = volume || !under ? 0 : 'height' in under ? under.height : under.storeys * (storey ?? 0)
  const standing = (from: HeightFrom, top: number): Standing => ({ from, top, bottom: bottom < top ? bottom : 0 })
  if (correction && 'height' in correction) return standing('architect', correction.height)
  if (height !== null) return standing('measured', height)
  if (storeys !== null && storey !== undefined) return standing('storeys', storeys * storey)
  const rule = known(heights.building)
  return rule === undefined ? UNKNOWN : standing('rule', rule)
}

export function treeStanding({ id, height }: Tree, { heights, corrections }: Surroundings): Standing {
  const correction = find(corrections, id)
  if (correction && 'height' in correction) return { from: 'architect', top: correction.height, bottom: 0 }
  if (height !== null) return { from: 'measured', top: height, bottom: 0 }
  const rule = known(heights.tree)
  return rule === undefined ? UNKNOWN : { from: 'rule', top: rule, bottom: 0 }
}

export const isHidden = ({ corrections }: Surroundings, id: string): boolean => {
  const correction = find(corrections, id)
  return correction !== undefined && 'hidden' in correction
}

/** What the maps do not say, with how many neighbours or trees wait for the answer of the architect, given or not. */
export function openHeights({ neighbours, trees }: Pick<Extract, 'neighbours' | 'trees'>, around: Surroundings): Array<{ field: keyof Surroundings['heights']; count: number; value: Value }> {
  const nothing: Value = { status: 'unknown' }
  const bare = { ...around, heights: { storey: nothing, building: nothing, tree: nothing } }
  const waits = ({ id }: { id: string }, { from }: Standing) => from === 'unknown' && !isHidden(around, id)
  const open = neighbours.filter((one) => waits(one, standingOf(one, bare)))
  const counts = {
    storey: open.filter(({ storeys }) => storeys !== null).length,
    building: open.filter(({ storeys }) => storeys === null).length,
    tree: trees.filter((tree) => waits(tree, treeStanding(tree, bare))).length,
  }
  return (['storey', 'building', 'tree'] as const).filter((field) => counts[field] > 0)
    .map((field) => ({ field, count: counts[field], value: around.heights[field] }))
}
