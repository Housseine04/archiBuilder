import { capital, decimal, entryName, fieldName, metres, squareMetres } from '../core/french'
import { COLLECTIONS, type Place } from '../core/links'
import { lengthName } from '../core/length-names'
import { contentsOf, inspectSettings, type Inspection } from '../core/shape'
import type { Collection, Field, Id, Origin, Point, Project, WrittenDimension } from '../core/types'
import { find } from '../core/values'
import { measured } from './place'
import type { Spot } from './types'

/** Something that the project took from a sheet, to be shown at its place. */
export interface Note {
  /** The same as long as the value stays where it is. */
  id: string
  kind: 'dimension' | 'area' | 'value'
  /** One place, or the two ends of a dimension. Null when it was given without a place. */
  at: readonly Point[] | null
  /** As it is written: "5,00 m", "12,40 m²". */
  text: string
  /** In French, what it says: « Hauteur entre RDC et R+1 », « Séjour ». */
  about: string
  /** Measured on the sheet, and not read on it. */
  isMeasured: boolean
  /** Where it is kept. The settings have no entry of their own. */
  place: (Place & { field?: Field }) | { in: 'settings'; field: Field }
}

/** Every figure of the project that comes from this sheet, from the top to the bottom. */
export function notesOn(project: Project, sheet: Id): Note[] {
  const notes: Note[] = []
  for (const dimension of Object.values(project.dimensions)) {
    if (dimension.sheet !== sheet) continue
    notes.push({
      id: dimension.id, kind: 'dimension', at: dimension.at ? spotsOf(dimension.at) : null, text: metres(dimension.value),
      about: meaningOf(project, dimension), isMeasured: false, place: { in: 'dimensions', id: dimension.id },
    })
  }

  function collect({ claims, values }: Inspection, name: string, placeOf: (field: Field) => Note['place']) {
    for (const { at: field, data } of claims) {
      const origin = from(data.origin, sheet)
      // A shape that was seen has no figure.
      const { value } = data as { value?: number }
      if (!origin || value === undefined) continue
      const isArea = field.at(-1) === 'printedArea'
      // What else was found for a value is kept inside it.
      const inside = field.indexOf('candidates')
      const of = inside < 0 ? field : field.slice(0, inside)
      const rule = values.find(({ at }) => at.join() === of.join())?.rule
      const place = placeOf(field)
      notes.push({
        id: [place.in, 'id' in place ? place.id : '', ...field].join('/'), kind: isArea ? 'area' : 'value', at: origin.at ? [origin.at] : null,
        text: isArea ? squareMetres(value) : rule === 'direction' || rule === 'slope' ? `${decimal(value)}°` : rule === 'count' ? String(value) : metres(value),
        about: isArea ? name : place.in === 'settings' ? 'Direction du nord' : `${name}, ${fieldName(of)}`,
        isMeasured: origin.kind === 'measured', place,
      })
    }
  }
  for (const collection of COLLECTIONS) {
    for (const entry of Object.values(project[collection])) {
      collect(contentsOf(collection, entry), nameOf(project, collection, entry), (field) => ({ in: collection, id: entry.id, field }))
    }
  }
  collect(inspectSettings(project.settings), '', (field) => ({ in: 'settings', field }))
  return notes.sort((a, b) => (a.at?.[0]?.[1] ?? Infinity) - (b.at?.[0]?.[1] ?? Infinity))
}

const from = (origin: Origin | undefined, sheet: Id) =>
  (origin && (origin.kind === 'written' || origin.kind === 'measured') && origin.sheet === sheet ? origin : null)

/** Both ends at the same place: only the figure itself was shown. */
const spotsOf = ([a, b]: readonly [Point, Point]): readonly Point[] => (a[0] === b[0] && a[1] === b[1] ? [a] : [a, b])

const nameOf = (project: Project, collection: Collection, entry: { id: Id; name?: string }) =>
  entry.name || capital(entryName(project, collection, entry.id))

/** « Cote 3 » is a name that the app gave. */
const isNumbered = (label: string) => /^Cote [\d,]+( sur |$)/.test(label)

function meaningOf(project: Project, { measures }: WrittenDimension): string {
  if (measures.kind === 'length') {
    if (!measures.between || !isNumbered(measures.label)) return measures.label
    const { noun, rest } = lengthName(project, [measures.between.from, measures.between.to])
    return capital(`${noun} ${rest}`)
  }
  if (measures.kind === 'chain') return `Total de ${measures.parts.length} cotes`
  const [from, to] = [measures.from, measures.to].map((id) => find(project.levels, id)?.name ?? '?')
  return `Hauteur entre ${from} et ${to}`
}

/** What the sheet itself gives for a dimension, beside what is written. Null without a scale, or when its ends are not known. */
export function measuredOn(project: Project, { sheet, at, value }: WrittenDimension): { length: number; difference: number } | null {
  const metresPerPixel = find(project.sheets, sheet)?.placed?.metresPerPixel
  if (metresPerPixel === undefined || !at || spotsOf(at).length < 2) return null
  const length = measured(metresPerPixel, at as readonly [Spot, Spot])
  return { length, difference: length - value }
}
