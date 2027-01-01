import { sizesOf } from '../../core/opening'
import type { Height, Opening, Param, Project } from '../../core/types'
import { clean, find, heightOf, resolve } from '../../core/values'
import { frameOf, leafPanel, spansBetween, uprightsOf, type Span } from '../../shapes/panes'
import { levelText } from '../number'
import { spread, type Box } from './sketch'
import { frontOf, wallOf } from './wall-section'

/** What stands for a size that is not known, in metres. It only gives the picture a shape: « ? » is written beside it. */
const SHOWN = 1

/** The middle of an upright or of a bar. */
export interface Mark {
  at: number
  /** Its place waits for a figure. */
  isOpen: boolean
}

/** An opening as its façade shows it, in metres from its left end and from its bottom. */
export interface OpeningPicture {
  width: number
  height: number
  isWidthOpen: boolean
  isHeightOpen: boolean
  /** The first jamb, from which the uprights are counted, is on the right. */
  isMirrored: boolean
  /** Width of the frame, of the uprights and of the bars. */
  frame: number
  /** In the order of the values of the opening. */
  uprights: Mark[]
  bars: Mark[]
  glass: Box[]
  /** What opens, and the side of its hinge as it is seen. */
  leaves: Array<Box & { hinge: 'left' | 'right' | null }>
  /** The bottom of the wall, under that of the opening. */
  floor: number | null
  /** The sill that is seen from here. */
  ledge: Box | null
  levels: Array<{ at: number; name: string }>
}

const marksOf = (project: Project, places: readonly Param[], size: number): Mark[] => {
  const known = places.map((one) => resolve(project, one))
  return spread(known, [0, size]).map((at, i) => ({ at, isOpen: known[i] === undefined }))
}

export function openingPicture(project: Project, opening: Opening): OpeningPicture {
  const { kind, mullions, transoms = [], ledge, leaf, width: wide } = opening
  const wall = wallOf(project, opening)
  const front = wall ? frontOf(project, wall) : 'right'
  const isMirrored = front === 'left'
  const [knownWidth, { sill, height: knownHeight }] = [resolve(project, wide), sizesOf(project, opening)]
  const isTall = knownHeight !== undefined && knownHeight > 0
  const width = knownWidth ?? (isTall ? knownHeight : SHOWN)
  const height = isTall ? knownHeight : width
  const frame = frameOf(opening)

  const uprights = kind === 'void' ? [] : mullions ? marksOf(project, mullions, width)
    : uprightsOf(project, opening, { from: 0, to: width, lean: [0, 0] }, [0, width]).map((at) => ({ at, isOpen: false }))
  const bars = kind === 'void' ? [] : marksOf(project, transoms, height)
  const inside = (marks: readonly Mark[], size: number) => marks.map(({ at }) => at).filter((at) => at > 0 && at < size).sort((a, b) => a - b)
  const columns = spansBetween([0, width], inside(uprights, width), frame)
  // A door has no frame at its foot.
  const rows = spansBetween([kind === 'door' ? -frame : 0, height], inside(bars, height), frame)

  const seen = ([from, to]: Span): Span => (isMirrored ? [width - to, width - from] : [from, to])
  const box = (column: Span, [low, high]: Span): Box => ({ left: seen(column)[0], right: seen(column)[1], low, high })
  const opens = kind === 'door' && columns.length > 0 ? columns[leafPanel(opening, columns)] : undefined
  const middle = opens && (opens[0] + opens[1]) / 2
  const halves = !opens ? [] : leaf?.double ? [{ column: [opens[0], middle!] as Span, hinge: 'start' as const }, { column: [middle!, opens[1]] as Span, hinge: 'end' as const }]
    : [{ column: opens, hinge: leaf?.hinge ?? null }]
  const lowest = rows[0]

  const [thick, beside] = [ledge && resolve(project, ledge.thickness), ledge?.beside && resolve(project, ledge.beside)]
  const bottom = offsetBelow(project, opening.sillAt, 0)
  // Both can follow one level, which is then drawn once.
  const top = isTall && !(bottom !== undefined && opening.headAt?.level === opening.sillAt?.level) ? offsetBelow(project, opening.headAt, height) : undefined
  const named = (at: number | undefined, height: Height | undefined) => {
    const level = height && find(project.levels, height.level)
    const elevation = level && heightOf(project, { level: level.id })
    return level && at !== undefined ? [{ at, name: elevation === undefined ? level.name : `${level.name} ${levelText(elevation)}` }] : []
  }
  return {
    width, height, isWidthOpen: knownWidth === undefined, isHeightOpen: !isTall, isMirrored, frame,
    uprights: uprights.map(({ at, isOpen }) => ({ at: seen([at, at])[0], isOpen })), bars,
    glass: kind === 'void' ? [] : rows.flatMap((row) => columns.filter((column) => row !== lowest || column !== opens).map((column) => box(column, row))),
    leaves: lowest ? halves.map(({ column, hinge }) => ({ ...box(column, lowest), hinge: hinge === null ? null : (hinge === 'start') !== isMirrored ? 'left' : 'right' })) : [],
    floor: sill === undefined ? null : clean(-sill),
    ledge: ledge && ledge.side === front && thick !== undefined ? { left: -(beside ?? 0), right: width + (beside ?? 0), low: -thick, high: 0 } : null,
    levels: [...named(bottom, opening.sillAt), ...named(top, opening.headAt)],
  }
}

/** Where the level of a height is, when the height itself is at `at`. */
function offsetBelow(project: Project, height: Height | undefined, at: number): number | undefined {
  if (!height) return undefined
  const offset = height.offset === undefined ? 0 : resolve(project, height.offset)
  return offset === undefined ? undefined : clean(at - offset)
}

/** Which part of an opening a hand moves in its picture. */
export interface Pulled {
  field: 'mullions' | 'transoms'
  index: number
  /** In metres, as the opening keeps it. */
  at: number
}

/** A centimetre, as the fields beside the picture. */
const STEP = 0.01

/** Where an upright or a bar goes when the hand has moved by some metres. It stays in the opening. */
export function pulledTo({ width, height, isMirrored, uprights, bars }: OpeningPicture, { field, index }: Pick<Pulled, 'field' | 'index'>, by: number): Pulled {
  const isUpright = field === 'mullions'
  const size = isUpright ? width : height
  const start = (isUpright ? uprights : bars)[index]!.at
  const at = Math.min(size - STEP, Math.max(STEP, start + by))
  return { field, index, at: clean(Math.round((isUpright && isMirrored ? size - at : at) / STEP) * STEP) }
}

/** What an opening is while its upright or its bar is in the hand. */
export const withPulled = (opening: Opening, { field, index, at }: Pulled): Opening => ({
  ...opening, [field]: (opening[field] ?? []).map((one, i): Param => (i === index ? { status: 'confirmed', value: at, origin: { kind: 'architect' } } : one)),
})
