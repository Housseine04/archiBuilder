import { segmentsOf } from '../core/path'
import type { Id, Project, Stair } from '../core/types'
import { find, resolve } from '../core/values'
import { wellsOver } from '../core/wells'
import { free, outlineOf, piecesOf } from './body'
import { causeOf, type Missing } from './missing'
import type { Polygon } from './polygon'
import { polygonOf } from './rings'
import { stripOf } from './strip'
import { elementsOf } from './walls'

/** What a stair takes of a room. Its place is not known while its width is missing. */
export interface Stairwell {
  stair: Stair
  place: Polygon | null
  missing: Missing[]
}

/** The stairs that leave from a storey, and the holes of its floors where others arrive or that are left over them. */
export function stairwellsOf(project: Project, storeyId: Id): Stairwell[] {
  const storey = find(project.storeys, storeyId)
  const stairs = Object.values(project.elements).filter((element) => element.type === 'stair')
  const slabs = elementsOf(project, storeyId, 'slab')
  return stairs.flatMap((stair): Stairwell[] => {
    if (stair.storey === storeyId) return [standing(project, stair)]
    return storey ? wellsOver(project, stair, storey, slabs).flatMap((hole) => polygonOf(hole) ?? []).map((place) => ({ stair, place, missing: [] })) : []
  })
}

function standing(project: Project, stair: Stair): Stairwell {
  const width = resolve(project, stair.width)
  if (width === undefined) return { stair, place: null, missing: [causeOf(project, stair.width, { in: 'elements', id: stair.id, field: ['width'] })] }
  const strips = segmentsOf(stair.path, false).map((segment) => stripOf(segment, width / 2))
  const isThere = width > 0 && strips.length > 0
  const body = { id: stair.id, strips, offsets: [width / 2, -width / 2], height: undefined, leftOut: 0 }
  return { stair, place: isThere ? outlineOf(piecesOf(body, free, free)) : null, missing: [] }
}
