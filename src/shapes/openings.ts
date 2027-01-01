import { capital, elementName, nounOf } from '../core/french'
import { sizesOf } from '../core/opening'
import type { Layer, Opening, Param, Project, Wall } from '../core/types'
import { find, resolve } from '../core/values'
import { pathLength, type WallShape } from '../plan'
import { crosses } from '../plan/walls'
import { FRAME } from './display'
import { doorPieces, windowPieces, type Hole, type Seat } from './joinery'
import type { Block, Kit } from './kit'
import { ledgeOf } from './ledges'
import type { WallPart, WallParts } from './parts'
import { flat, looksOf, missingValues, readingOf, shapeOf } from './reading'
import type { Piece, Shape } from './types'

/** The wall around an opening. */
export interface Around {
  wall: Wall
  parts: WallParts
  shape: Extract<WallShape, { ok: true }>
}

/** What a wall needs to be cut. `nameOf` completes the name of a size, such as "la hauteur". */
export function readOpening(project: Project, opening: Opening, nameOf?: (size: string) => string) {
  const { sillAt, headAt } = opening
  const read = readingOf(project)
  const value = (field: 'position' | 'width' | 'sill' | 'height', own: string, name: string) => read.value(opening[field], nameOf?.(name) ?? own)
  value('position', 'sa position', 'la position')
  value('width', 'sa largeur', 'la largeur')
  if (sillAt) read.height(sillAt, nameOf?.('le décalage du bas') ?? 'le décalage de son bas')
  else value('sill', 'son allège', "l'allège")
  if (headAt) read.height(headAt, nameOf?.('le décalage du haut') ?? 'le décalage de son haut')
  else value('height', 'sa hauteur', 'la hauteur')
  const { sill = Number.NaN, height = Number.NaN } = sizesOf(project, opening)
  return { sill, height, unknown: [...new Set(read.unknown)] }
}

/** What fills an opening: frame, glass and leaves, and its sill. */
export function makeOpening(project: Project, opening: Opening, around: Around, kit: Kit): Shape {
  const { parts: { base }, shape } = around
  const { sill, height, unknown } = readOpening(project, opening)
  const hole = holeOf(opening, around)
  if (!hole) {
    const place = shape.incomplete.find(({ id }) => id === opening.id)
    const it = nounOf(opening).feminine ? 'elle' : 'il'
    const reason = unknown.length > 0 ? missingValues(unknown)
      : !place ? `${it} est en dehors de son mur`
      : height < 1e-6 ? "son haut n'est pas au-dessus de son bas"
      : crosses(place, shape) ? "ses tableaux se croisent dans l'épaisseur du mur"
      : `${it} dépasse de son mur`
    return flat(project, opening, reason, place?.polygon ?? null, base + sill)
  }
  const looks = looksOf(project, opening.finish)
  const seat = seatAt(project, opening, around, hole.low)
  const made = shapeOf(opening, [
    ...(opening.kind === 'void' ? []
      : opening.kind === 'door' ? doorPieces(project, opening, hole, seat, around.wall.external, looks, kit)
      : windowPieces(project, opening, hole, seat, looks, kit)),
    ledgePiece(project, opening, around, kit),
  ])
  return { ...made, incomplete: lackingIn(project, opening, hole) }
}

function holeOf({ id }: Opening, { wall: { path }, parts: { base }, shape }: Around): Hole | undefined {
  const placed = shape.openings.find((one) => one.id === id)
  return placed && { path, from: Math.max(0, placed.from), to: Math.min(pathLength(path), placed.to), lean: placed.lean, low: base + placed.sill, high: base + placed.head }
}

function ledgePiece(project: Project, opening: Opening, around: Around, kit: Kit): Piece | null {
  const blocks = ledgeBlocks(project, opening, around)
  const volume = blocks.length > 0 ? kit.compose(blocks.map((block) => ({ block, without: [] })), []) : null
  return volume && { role: 'frame', finish: opening.ledge?.finish ?? null, ...volume }
}

/** The sill of an opening: what takes the place of the wall under it, and what comes out of the wall. None while it has no thickness. */
export function ledgeBlocks(project: Project, opening: Opening, around: Around): Block[] {
  const { wall, parts: { base }, shape } = around
  const { ledge } = opening
  const hole = holeOf(opening, around)
  const placed = shape.openings.find(({ id }) => id === opening.id)
  const thickness = ledge && resolve(project, ledge.thickness)
  if (!hole || !placed || !thickness) return []
  const { high, low } = { high: hole.low, low: hole.low - thickness }
  const { offsets } = partAt(around.parts, low)
  const { left, right } = seatAt(project, opening, around, low)
  const middle = (left + right) / 2
  // It goes under the frame as far as its face, or through the whole wall when there is none.
  const inner = opening.kind === 'void' ? (ledge.side === 'left' ? offsets.at(-1)! : offsets[0]!)
    : ledge.side === 'left' ? Math.max(left, middle + FRAME.depth / 2) : Math.min(right, middle - FRAME.depth / 2)
  const { under, beyond } = ledgeOf(project, opening, wall, placed, offsets, inner)!
  return [
    ...(under ? [{ polygons: [under], within: [placed.polygon], low: Math.max(base, low), high }] : []),
    ...(beyond ? [{ polygons: [beyond], low, high }] : []),
  ]
}

/** What is not known of an opening that is there, or cannot be shown. */
function lackingIn(project: Project, opening: Opening, { from, to, low, high }: Hole): string[] {
  const { jambs, mullions = [], transoms = [], ledge } = opening
  const read = readingOf(project)
  for (const angle of [jambs?.start, jambs?.end]) if (angle) read.value(angle, "l'angle d'un tableau")
  for (const one of mullions) read.value(one, "la place d'un montant")
  for (const one of transoms) read.value(one, "la place d'une traverse")
  if (ledge) {
    read.value(ledge.out, 'la saillie de son appui')
    read.value(ledge.thickness, "l'épaisseur de son appui")
    if (ledge.beside) read.value(ledge.beside, 'le débord de son appui')
  }
  const isOutside = (places: readonly Param[], size: number) => places.some((one) => {
    const at = resolve(project, one)
    return at !== undefined && (at <= 0 || at >= size)
  })
  const name = capital(elementName(project, opening))
  return [
    ...(read.unknown.length > 0 ? [`${name} n'est pas encore ${nounOf(opening).feminine ? 'complète' : 'complet'} : ${missingValues([...new Set(read.unknown)])}.`] : []),
    ...(isOutside(mullions, to - from) ? [`${name} n'a pas tous ses montants : l'un d'eux n'est pas entre ses tableaux.`] : []),
    ...(isOutside(transoms, high - low) ? [`${name} n'a pas toutes ses traverses : l'une d'elles n'est pas entre son bas et son haut.`] : []),
  ]
}

/** Which part of a wall is at a height. */
const partAt = ({ parts }: WallParts, height: number): WallPart => parts.find(({ high }) => height < high - 1e-6) ?? parts.at(-1)!

/** Where the surfaces of a room end in an opening: behind the frame, or in the middle of a wall that has none there. */
export function endIn(opening: Opening, wall: Wall, offsets: readonly number[], layers: readonly Layer[]): number {
  const { left, right } = opening.kind === 'void' ? whole(offsets) : seatIn(opening, wall, offsets, layers)
  return (left + right) / 2
}

function seatAt(project: Project, opening: Opening, { wall, parts }: Around, height: number): Seat {
  const { offsets, assembly } = partAt(parts, height)
  return seatIn(opening, wall, offsets, find(project.assemblies, assembly)!.layers)
}

const whole = (offsets: readonly number[]): Seat => ({ left: offsets[0]!, right: offsets.at(-1)! })

/** A frame stands where the insulation and the cavity are, which it hides, or in the middle of a wall without them. That of an internal door is as deep as the wall. */
export function seatIn({ kind }: Opening, { external }: Wall, offsets: readonly number[], layers: readonly Layer[]): Seat {
  if (kind === 'door' && !external) return whole(offsets)
  const isHidden = ({ role }: Layer) => role === 'insulation' || role === 'cavity'
  const [first, last] = [layers.findIndex(isHidden), layers.findLastIndex(isHidden)]
  if (first >= 0) return { left: offsets[first]!, right: offsets[last + 1]! }
  const middle = (offsets[0]! + offsets.at(-1)!) / 2
  return { left: middle, right: middle }
}
