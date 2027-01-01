import { quoted } from '../core/french'
import { lengthName } from '../core/length-names'
import type { Command, Field, Id, Point, Project, Sheet, Tie, WrittenDimension } from '../core/types'
import { find, known } from '../core/values'
import { betweenOn } from './between'
import { fromStraight, inverse, seen, times } from './homography'
import { notesOn } from './notes'
import { followed, scaledBy, toProject } from './place'
import type { Size, Source, Spot } from './types'

/** What the architect says about the sheets, as commands of the core. Every function gives one step to undo. */

export const sizeOf = ([width, height]: NonNullable<Sheet['size']>): Size => ({ width, height })

/** What a figure of the sheet says. */
export type Meaning =
  /** A length between two places, with the name of what it measures. `between`: what the architect said that it runs between, or null for nothing of the model. Without it, the app looks for it. */
  | { kind: 'length'; label: string; between?: Tie | null }
  /** The sum of other dimensions. */
  | { kind: 'total'; parts: Id[] }
  /** The height from one level to another. */
  | { kind: 'levels'; from: Id; to: Id }
  /** The height of a level above 0,00. */
  | { kind: 'level'; level: Id }
  /** The area printed in a room. */
  | { kind: 'area'; room: Id }

export interface Figure {
  /** The id of a new dimension. */
  id: Id
  sheet: Id
  value: number
  /** As it was typed. */
  text: string
  /** The two ends of what it measures, or only where it is written. */
  at: readonly [Spot] | readonly [Spot, Spot]
}

/** A place tapped on a sheet is missed by less than this, in pixels of the straight picture. */
const MISSED = 6

/** The ends of a figure stand on something, and the eye of the architect has put them there. */
const FOUND = 0.9

/** What a figure of a plan measures in the model, once its sheet lies on the building, with its name: « largeur de la fenêtre « F1 » ». The app found it, so it says how sure it is. */
export function measuredBy(project: Project, { sheet: id, at }: Pick<Figure, 'sheet' | 'at'>): { between: Tie; name: string } | null {
  const sheet = find(project.sheets, id)
  if (sheet?.shows.kind !== 'plan' || !sheet.placed || !sheet.size || at.length < 2) return null
  const [placed, size, precision] = [sheet.placed, sizeOf(sheet.size), MISSED * sheet.placed.metresPerPixel]
  const found = betweenOn(project, sheet.shows.storey, [toProject(placed, size, at[0]), toProject(placed, size, at[1]!)], precision)
  if (!found) return null
  const { noun, rest } = lengthName(project, [found.from, found.to])
  return { between: { ...found, seen: { status: 'proposed', origin: { kind: 'measured', sheet: id, precision }, certainty: FOUND } }, name: `${noun} ${rest}` }
}

/** Keeps a figure as it is written, even when it disagrees: the core then asks its questions. Gives the reason when it has no meaning yet. */
export function recorded(project: Project, figure: Figure, meaning: Meaning): Command[] | { refused: string } {
  const { id, sheet, value, text, at } = figure
  const between = meaning.kind === 'length' && meaning.between !== undefined ? meaning.between : measuredBy(project, figure)?.between
  const dimension = (size: number, measures: WrittenDimension['measures']): Command[] =>
    [{ do: 'add', to: 'dimensions', entry: { id, sheet, value: size, at: [at[0], at[1] ?? at[0]], measures } }]
  const origin = { kind: 'written', sheet, at: at[0], text }
  switch (meaning.kind) {
    case 'length':
      return dimension(value, { kind: 'length', label: meaning.label, ...(between && { between }) })
    case 'total':
      return dimension(value, { kind: 'chain', parts: meaning.parts, ...(between && { between }) })
    case 'levels':
      return dimension(value, { kind: 'levels', from: meaning.from, to: meaning.to })
    case 'area':
      return [{ do: 'set', in: 'elements', id: meaning.room, field: ['printedArea'], to: { value, origin } }]
    case 'level': {
      const level = find(project.levels, meaning.level)
      const height = known(level?.elevation)
      if (height === undefined) return [{ do: 'set', in: 'levels', id: meaning.level, field: ['elevation'], to: { status: 'confirmed', value, origin } }]
      // The level already has its height. What is written here is kept beside it, as a height from 0,00.
      const zero = Object.values(project.levels).find(({ id, elevation }) => id !== meaning.level && known(elevation) === 0)
      if (!zero || value === 0) return { refused: `${quoted(level!.name)} a déjà sa hauteur. Pour la corriger, ouvrez les étages.` }
      return dimension(Math.abs(value), value > 0 ? { kind: 'levels', from: zero.id, to: meaning.level } : { kind: 'levels', from: meaning.level, to: zero.id })
    }
  }
}

/** Takes a figure away. What it was a part of has to go first, and the core says so. */
export function forgotten(project: Project, noteId: string, sheet: Id): Command[] {
  const note = notesOn(project, sheet).find(({ id }) => id === noteId)
  if (note?.kind === 'dimension' && note.place.in === 'dimensions') return [{ do: 'remove', from: 'dimensions', id: note.place.id }]
  if (note?.kind === 'area' && note.place.in !== 'settings') return [{ do: 'set', in: note.place.in, id: note.place.id, field: note.place.field!, to: null }]
  return []
}

/** The dimensions and the printed areas of a sheet go with it. The core refuses when something else still comes from it. */
export function withoutSheet(project: Project, sheet: Id): Command[] {
  const notes = notesOn(project, sheet)
  const gone = new Set(notes.filter(({ kind }) => kind === 'dimension').map(({ id }) => id))
  const isTotal = (id: Id) => project.dimensions[id]!.measures.kind === 'chain'
  // A total goes before its parts.
  const inOrder = [...notes].sort((a, b) => Number(gone.has(b.id) && isTotal(b.id)) - Number(gone.has(a.id) && isTotal(a.id)))
  return [...inOrder.flatMap(({ id }) => forgotten(project, id, sheet)), { do: 'remove', from: 'sheets', id: sheet }]
}

/** The trusted dimension gives the scale of its sheet. */
export function scaleFrom(project: Project, { sheet: id, at, value }: WrittenDimension): Command[] {
  const sheet = find(project.sheets, id)
  if (!sheet?.size || !at) return []
  return [{ do: 'set', in: 'sheets', id, field: ['placed'], to: scaledBy(sheet.placed, sizeOf(sheet.size), at, value) }]
}

/** Other corners give another picture: what was noted on the sheet, and its place in the building, go with the drawing. */
export function recut(project: Project, id: Id, source: Source, size: Size): Command[] {
  const sheet = project.sheets[id]!
  const commands: Command[] = [
    { do: 'set', in: 'sheets', id, field: ['source'], to: source },
    { do: 'set', in: 'sheets', id, field: ['size'], to: [size.width, size.height] },
  ]
  if (!sheet.source || !sheet.size) return commands
  const before = sizeOf(sheet.size)
  const way = times(inverse(fromStraight(source.corners, size.width, size.height)), fromStraight(sheet.source.corners, before.width, before.height))
  const move = (spot: Point): Point => seen(way, spot)
  if (sheet.placed) {
    const places: Spot[] = [[0, 0], [before.width, 0], [before.width, before.height], [0, before.height]]
    commands.push({ do: 'set', in: 'sheets', id, field: ['placed'], to: followed(sheet.placed, before, size, places.map((spot) => [spot, move(spot)])) })
  }
  for (const { at, place, kind } of notesOn(project, id)) {
    if (!at) continue
    if (kind === 'dimension' && place.in === 'dimensions') {
      commands.push({ do: 'set', in: 'dimensions', id: place.id, field: ['at'], to: project.dimensions[place.id]!.at!.map(move) })
      continue
    }
    const field: Field = [...place.field!, 'origin', 'at']
    commands.push(place.in === 'settings' ? { do: 'settings', field, to: move(at[0]!) } : { do: 'set', in: place.in, id: place.id, field, to: move(at[0]!) })
  }
  return commands
}

/** « Cote 1 », « Cote 2 »: a name for a length, until the architect gives a better one. */
export function nextLabel(project: Project): string {
  const labels = new Set(Object.values(project.dimensions).map(({ measures }) => (measures.kind === 'length' ? measures.label : '')))
  for (let n = 1; ; n++) if (!labels.has(`Cote ${n}`)) return `Cote ${n}`
}
