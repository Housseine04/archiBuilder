import { memo } from '../core/memo'
import type { Correction, Id, Point, SiteOutline, Surroundings } from '../core/types'
import { find } from '../core/values'
import type { Extract, Neighbour, Tree } from './types'

/** What stands around the building. */
export type Things = Pick<Extract, 'neighbours' | 'trees'>

const kept = memo<Surroundings, Things>()
const NONE: Correction = {}

/**
 * The neighbours and the trees as everything shows them: those of the maps with what the architect changed of them, then those that
 * the architect drew. Hidden ones are among them, for `isHidden`. The same lists come back until something changes.
 */
export function changed({ neighbours, trees }: Things, around: Surroundings): Things {
  return kept(around, [neighbours, trees], () => {
    const { corrections, own = {} } = around
    const added = Object.entries(own)
    return {
      neighbours: [
        ...neighbours.map((one): Neighbour => {
          const { outline, moved } = find(corrections, one.id) ?? NONE
          // Faces that the map measured do not follow another outline: it becomes a simple volume of its height.
          if (outline) return { ...one, footprint: outline, volume: null }
          return moved ? { ...one, footprint: shifted(one.footprint, moved), volume: one.volume && { ...one.volume, points: one.volume.points.map((value, i) => value + (moved[i % 3] ?? 0)) } } : one
        }),
        ...added.flatMap(([id, thing]): Neighbour[] => ('outline' in thing ? [{ id, footprint: thing.outline, volume: null, height: null, storeys: null, under: null }] : [])),
      ],
      trees: [
        ...trees.map((tree): Tree => {
          const { moved } = find(corrections, tree.id) ?? NONE
          return moved ? { ...tree, at: [tree.at[0] + moved[0], tree.at[1] + moved[1]] } : tree
        }),
        ...added.flatMap(([id, thing]): Tree[] => ('at' in thing ? [{ id, at: thing.at, height: null }] : [])),
      ],
    }
  })
}

export const shifted = (outline: SiteOutline, [x, y]: Point): SiteOutline => {
  const move = (ring: readonly Point[]) => ring.map(([u, v]): Point => [u + x, v + y])
  return outline.map(({ outer, holes }) => ({ outer: move(outer), holes: holes.map(move) }))
}

/** The middle of what an outline covers, by which a whole building is placed. */
export const middleOfOutline = (outline: SiteOutline): Point => {
  const corners = outline.flatMap(({ outer }) => outer)
  const [xs, ys] = [corners.map(([x]) => x), corners.map(([, y]) => y)]
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
}

export const isOwn = ({ own }: Surroundings, id: Id): boolean => own !== undefined && find(own, id) !== undefined

/** Who gave its outline and its place: the maps, or the architect, who drew, redrew or moved it. */
export function shapeFrom(around: Surroundings, id: Id): 'map' | 'architect' {
  const { outline, moved } = find(around.corrections, id) ?? NONE
  return outline || moved || isOwn(around, id) ? 'architect' : 'map'
}

/** Whether the real faces of the map gave way to a simple volume, because the architect redrew the outline. Taking the outline back brings them back. */
export const hasLostFaces = ({ neighbours }: Things, { corrections }: Surroundings, id: Id): boolean =>
  find(corrections, id)?.outline !== undefined && neighbours.some((one) => one.id === id && one.volume !== null)
