import { lengthOf } from '../core/geometry'
import { pointAt, segmentsOf } from '../core/path'
import { arrivesOn } from '../core/stairs'
import type { Id, Project, Stair } from '../core/types'
import { find, resolve } from '../core/values'
import { free, outlineOf, piecesOf } from './body'
import { causeOf, type Missing } from './missing'
import { contains, type Polygon } from './polygon'
import { polygonOf } from './rings'
import { stripOf } from './strip'
import { elementsOf } from './walls'

/** What a stair takes of a room. Its place is not known while its width is missing. */
export interface Stairwell {
  stair: Stair
  place: Polygon | null
  missing: Missing[]
}

/** Parts of the length of a stair where a hole above it is looked for. */
const SAMPLES = [0.1, 0.3, 0.5, 0.7, 0.9]

/** The stairs that leave from a storey, and the holes of its floors where others arrive. */
export function stairwellsOf(project: Project, storeyId: Id): Stairwell[] {
  const storey = find(project.storeys, storeyId)
  const stairs = Object.values(project.elements).filter((element) => element.type === 'stair')
  const holes = elementsOf(project, storeyId, 'slab').flatMap((slab) => slab.holes.flatMap((hole) => polygonOf(hole) ?? []))
  return stairs.flatMap((stair): Stairwell[] => {
    if (stair.storey === storeyId) return [standing(project, stair)]
    if (!storey || holes.length === 0 || !arrivesOn(project, stair, storey)) return []
    const length = lengthOf(stair.path)
    return holes.filter((hole) => SAMPLES.some((t) => contains(hole, pointAt(stair.path, length * t).at)))
      .map((place) => ({ stair, place, missing: [] }))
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
