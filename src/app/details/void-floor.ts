import type { Command, Path, Project, Room, Slab } from '../../core/types'
import { contains, type Polygon } from '../../plan/polygon'
import { polygonOf } from '../../plan/rings'
import { setAll } from '../panels/common'

/** The floors of its storey that go on through a void. */
export const unpierced = (project: Project, { at, storey }: Room): Slab[] =>
  Object.values(project.elements).filter((element): element is Slab => {
    if (element.type !== 'slab' || element.storey !== storey) return false
    const floor = polygonOf(element.outline, element.holes)
    return floor !== null && contains(floor, at)
  })

/** Whether a room that is no void stands in the same place: its floor would go with the hole. */
export const togetherWith = (project: Project, { id, storey }: Room, place: Polygon): boolean =>
  Object.values(project.elements).some((element) => element.type === 'room' && element.id !== id && element.storey === storey && element.use !== 'void' && contains(place, element.at))

/** A hole as large as the place, in each of these floors. */
export const pierce = (slabs: readonly Slab[], { outer }: Polygon): Command[] =>
  slabs.flatMap((slab) => setAll('elements', [slab], ['holes'], [...slab.holes, { points: [...outer] } satisfies Path]))
