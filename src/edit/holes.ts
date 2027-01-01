import type { Id, Path, Roof, Slab } from '../core/types'
import { find } from '../core/values'
import { flatten } from '../plan'
import { contains } from '../plan/polygon'
import { polygonOf } from '../plan/rooms'
import type { Scene } from './scene'
import type { Overlay, Touch } from './types'

/** The floor or the roof that is alone in the selection. */
export function pierced({ project }: Scene, [id, ...others]: readonly Id[]): Slab | Roof | null {
  const element = id === undefined || others.length > 0 ? undefined : find(project.elements, id)
  return element?.type === 'slab' || element?.type === 'roof' ? element : null
}

/** The hole under a touch, in what is selected. */
export function holeAt(scene: Scene, selected: readonly Id[], { at, isStraight }: Touch): number | null {
  const isUnder = (hole: Path) => {
    const polygon = polygonOf(hole)
    return polygon !== null && contains(polygon, at)
  }
  const index = isStraight ? -1 : (pierced(scene, selected)?.holes.findIndex(isUnder) ?? -1)
  return index < 0 ? null : index
}

export function holeContour(scene: Scene, selected: readonly Id[], index: number): Overlay[] {
  const hole = pierced(scene, selected)?.holes[index]
  return hole ? [{ kind: 'line', points: flatten(hole, true), closed: true, look: 'selected' }] : []
}
