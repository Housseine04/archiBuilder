import { nounOf } from '../core/french'
import type { Layer, Opening, Project, Wall } from '../core/types'
import { pathLength, type WallShape } from '../plan'
import { doorPieces, windowPieces, type Seat } from './joinery'
import type { Kit } from './kit'
import { flat, looksOf, missingValues, readingOf, shapeOf } from './reading'
import type { Shape } from './types'

/** The wall around an opening. */
interface Around {
  wall: Wall
  /** The height of its base. */
  base: number
  /** The faces and the limits between the layers, from left to right of the path. */
  offsets: readonly number[]
  layers: readonly Layer[]
  shape: Extract<WallShape, { ok: true }>
}

/** `nameOf` completes the name of a size, such as "la hauteur". */
export function readOpening(project: Project, opening: Opening, nameOf?: (size: string) => string) {
  const read = readingOf(project)
  const value = (field: 'position' | 'width' | 'sill' | 'height', own: string, name: string) => read.value(opening[field], nameOf?.(name) ?? own)
  value('position', 'sa position', 'la position')
  value('width', 'sa largeur', 'la largeur')
  return { sill: value('sill', 'son allège', "l'allège"), height: value('height', 'sa hauteur', 'la hauteur'), unknown: read.unknown }
}

/** What fills an opening: frame, glass and leaves. */
export function makeOpening(project: Project, opening: Opening, { wall, base, offsets, layers, shape }: Around, kit: Kit): Shape {
  const { sill, height, unknown } = readOpening(project, opening)
  const placed = shape.openings.find(({ id }) => id === opening.id)
  if (!placed) {
    const place = shape.incomplete.find(({ id }) => id === opening.id)?.polygon ?? null
    const reason = unknown.length > 0 ? missingValues(unknown) : `${nounOf(opening).feminine ? 'elle' : 'il'} ${place ? 'dépasse' : 'est en dehors'} de son mur`
    return flat(project, opening, reason, place, base + sill)
  }
  if (opening.kind === 'void') return shapeOf(opening, [])

  const hole = {
    path: wall.path, from: Math.max(0, placed.from), to: Math.min(pathLength(wall.path), placed.to), low: base + sill, high: base + sill + height,
  }
  const looks = looksOf(project, opening.finish)
  if (opening.kind !== 'door') return shapeOf(opening, windowPieces(hole, seatOf(offsets, layers), opening.panels ?? 1, looks, kit))
  const seat = wall.external ? seatOf(offsets, layers) : { left: offsets[0]!, right: offsets.at(-1)! }
  return shapeOf(opening, doorPieces(hole, seat, wall.external, opening.leaf, looks, kit))
}

/** Where the surfaces of a room end in an opening: behind the frame, or in the middle of a wall that has none there. */
export function endIn({ kind }: Opening, { external }: Wall, offsets: readonly number[], layers: readonly Layer[]): number {
  const isFramed = kind === 'window' || kind === 'glazed' || (kind === 'door' && external)
  const { left, right } = isFramed ? seatOf(offsets, layers) : { left: offsets[0]!, right: offsets.at(-1)! }
  return (left + right) / 2
}

/** A frame stands where the insulation and the cavity are, which it hides, or in the middle of a wall without them. */
function seatOf(offsets: readonly number[], layers: readonly Layer[]): Seat {
  const isHidden = ({ role }: Layer) => role === 'insulation' || role === 'cavity'
  const [first, last] = [layers.findIndex(isHidden), layers.findLastIndex(isHidden)]
  if (first >= 0) return { left: offsets[first]!, right: offsets[last + 1]! }
  const middle = (offsets[0]! + offsets.at(-1)!) / 2
  return { left: middle, right: middle }
}
