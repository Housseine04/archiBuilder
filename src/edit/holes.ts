import type { Footing, Id, Path, Roof, Slab } from '../core/types'
import { find } from '../core/values'
import { flatten } from '../plan'
import { contains } from '../plan/polygon'
import { polygonOf } from '../plan/rooms'
import type { Scene } from './scene'
import type { Overlay, Touch } from './types'

/** The floor, the roof or the footing that is alone in the selection. */
export function pierced({ project }: Scene, [id, ...others]: readonly Id[]): Slab | Roof | Footing | null {
  const element = id === undefined || others.length > 0 ? undefined : find(project.elements, id)
  return element?.type === 'slab' || element?.type === 'roof' || element?.type === 'footing' ? element : null
}

/** The same without one of its holes. The sides of a roof are counted ring after ring: what is said of the later ones follows them. */
export function withoutHole<T extends Slab | Roof | Footing>(element: T, index: number): T {
  const holes = element.holes?.filter((_, i) => i !== index)
  if (element.type !== 'roof') return { ...element, holes }
  const [first, count] = [element.outline.points.length + countOf(element.holes.slice(0, index)), countOf(element.holes.slice(index, index + 1))]
  const numberOf = (side: number) => (side < first ? side : side < first + count ? null : side - count)
  const renumbered = <V>(of: Record<number, V>): Record<number, V> => Object.fromEntries(Object.entries(of).flatMap(([side, value]) => {
    const next = numberOf(Number(side))
    return next === null ? [] : [[next, value]]
  }))
  return {
    ...element, holes, slopes: renumbered(element.slopes), ...(element.sides && { sides: renumbered(element.sides) }),
    ...(element.openings && { openings: element.openings.flatMap((opening) => {
      const side = numberOf(opening.side)
      return side === null ? [] : [{ ...opening, side }]
    }) }),
  }
}

const countOf = (rings: readonly Path[]) => rings.reduce((total, { points }) => total + points.length, 0)

/** The hole under a touch, in what is selected. */
export function holeAt(scene: Scene, selected: readonly Id[], { at, isStraight }: Touch): number | null {
  const isUnder = (hole: Path) => {
    const polygon = polygonOf(hole)
    return polygon !== null && contains(polygon, at)
  }
  const index = isStraight ? -1 : (pierced(scene, selected)?.holes?.findIndex(isUnder) ?? -1)
  return index < 0 ? null : index
}

export function holeContour(scene: Scene, selected: readonly Id[], index: number): Overlay[] {
  const hole = pierced(scene, selected)?.holes?.[index]
  return hole ? [{ kind: 'line', points: flatten(hole, true), closed: true, look: 'selected' }] : []
}
