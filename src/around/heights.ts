import type { Id, Surroundings, Value } from '../core/types'
import { find, known } from '../core/values'
import { changed, type Things } from './changes'
import type { HeightFrom, Neighbour, Tree } from './types'

/** From the ground. `bottom` is above zero for what stands over a passage. */
export interface Standing {
  from: HeightFrom
  top: number
  bottom: number
}

const UNKNOWN: Standing = { from: 'unknown', top: 0, bottom: 0 }

/** The height that the architect gave to a neighbour or a tree, of the maps or drawn. */
const givenTo = ({ corrections, own }: Surroundings, id: Id): number | undefined => find(corrections, id)?.height ?? (own && find(own, id))?.height

/**
 * How high a neighbour stands: what the architect gave, what the map gives, its storeys at the height that the architect gave
 * for one, then the height chosen for all the others. Without any of these, it stays unknown.
 */
export function standingOf({ id, height, storeys, under, volume }: Neighbour, around: Surroundings): Standing {
  const { heights } = around
  const given = givenTo(around, id)
  const storey = known(heights.storey)
  const bottom = volume || !under ? 0 : 'height' in under ? under.height : under.storeys * (storey ?? 0)
  const standing = (from: HeightFrom, top: number): Standing => ({ from, top, bottom: bottom < top ? bottom : 0 })
  if (given !== undefined) return standing('architect', given)
  if (height !== null) return standing('measured', height)
  if (storeys !== null && storey !== undefined) return standing('storeys', storeys * storey)
  const rule = known(heights.building)
  return rule === undefined ? UNKNOWN : standing('rule', rule)
}

export function treeStanding({ id, height }: Tree, around: Surroundings): Standing {
  const given = givenTo(around, id)
  if (given !== undefined) return { from: 'architect', top: given, bottom: 0 }
  if (height !== null) return { from: 'measured', top: height, bottom: 0 }
  const rule = known(around.heights.tree)
  return rule === undefined ? UNKNOWN : { from: 'rule', top: rule, bottom: 0 }
}

export const isHidden = ({ corrections }: Surroundings, id: string): boolean => find(corrections, id)?.hidden === true

/** What nobody says, with how many neighbours or trees wait for the answer of the architect, given or not. Those that the architect drew without a height wait too. */
export function openHeights(maps: Things, around: Surroundings): Array<{ field: keyof Surroundings['heights']; count: number; value: Value }> {
  const { neighbours, trees } = changed(maps, around)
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
