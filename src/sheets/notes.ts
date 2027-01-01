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

  function collect(found: Inspection, name: string, placeOf: (field: Field) => Note['place']) {
    for (const { field, origin, text, isArea } of readingsOf(found)) {
      // A shape that was seen has no figure.
<<<<<<< ours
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
=======
      if (origin.sheet !== sheet || text === null) continue
      const place = placeOf(field)
      notes.push({
        id: [place.in, 'id' in place ? place.id : '', ...field].join('/'), kind: isArea ? 'area' : 'value', at: origin.at ? [origin.at] : null, text,
        about: isArea ? name : place.in === 'settings' ? 'Direction du nord' : `${name}, ${fieldName(field)}`, isMeasured: origin.kind === 'measured', place,
>>>>>>> theirs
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

type FromSheet = Extract<Origin, { sheet: Id }>

/** Each claim of an entry that came from a sheet. Without text, its shape or its name was seen there. */
function readingsOf({ claims, values }: Inspection): Array<{ field: Field; origin: FromSheet; text: string | null; isArea: boolean }> {
  return claims.flatMap(({ at: field, data }) => {
    const { origin, value } = data as { origin?: Origin; value?: number }
    if (!origin || !('sheet' in origin)) return []
    const isArea = field.at(-1) === 'printedArea'
    const rule = values.find(({ at }) => at === field)?.rule
    const text = value === undefined ? null
      : isArea ? squareMetres(value) : rule === 'direction' || rule === 'slope' ? `${decimal(value)}°` : rule === 'count' ? String(value) : metres(value)
    return [{ field, origin, text, isArea }]
  })
}

/** A place on a sheet, and what one entry of the project took there: « Largeur 1,20 m, hauteur 2,15 m ». */
export interface Source {
  sheet: Id
  at: Point | null
  text: string
}

/** Where on the sheets an entry, or one field of it, comes from. */
export function sourcesOf(project: Project, place: Place & { field?: Field }): Source[] {
  if (place.in === 'dimensions') {
    const dimension = find(project.dimensions, place.id)
    return dimension ? [{ sheet: dimension.sheet, at: dimension.at?.[0] ?? null, text: `${capital(meaningOf(project, dimension))} ${metres(dimension.value)}` }] : []
  }
  const entry = find<{ id: Id }>(project[place.in], place.id)
  if (!entry) return []
  const sources = new Map<string, Source>()
  for (const { field, origin, text, isArea } of readingsOf(contentsOf(place.in, entry))) {
    if (place.field && place.field.join('/') !== field.join('/')) continue
    const what = text === null ? 'forme' : `${isArea ? 'surface écrite' : fieldName(field)} ${text}`
    const key = `${origin.sheet} ${origin.at}`
    const before = sources.get(key)
    sources.set(key, { sheet: origin.sheet, at: origin.at ?? null, text: before ? `${before.text}, ${what}` : capital(what) })
  }
  return [...sources.values()]
}

/**
 * Where on the sheets all of this comes from. A figure that is asked about has its own row. What only follows it, such as the nine
 * walls that stand on a level, is one row for each sheet, and none when this sheet already has a figure.
 */
export function sourcesOfAll(project: Project, places: ReadonlyArray<Place & { field?: Field }>): Source[] {
  const isFigure = (place: Place & { field?: Field }) => places.length === 1 || place.field !== undefined || place.in === 'dimensions'
  const figures = places.filter(isFigure).flatMap((place) => sourcesOf(project, place))
  const others = new Map<Id, Source[]>()
  for (const place of places) if (!isFigure(place)) {
    const seen = new Map(sourcesOf(project, place).map((source) => [source.sheet, source]))
    for (const [sheet, source] of seen) others.set(sheet, [...others.get(sheet) ?? [], source])
  }
  return [...figures, ...[...others].filter(([sheet]) => !figures.some((one) => one.sheet === sheet))
    .map(([, [first, ...more]]) => (more.length === 0 ? first! : { ...first!, text: `${more.length + 1} éléments relevés` }))]
}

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
