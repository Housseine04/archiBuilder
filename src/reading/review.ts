import { capital, decimal, elementName, entryName, fieldName, metres, nounOf, quoted } from '../core/french'
import { originText } from '../core/origins'
import { fieldOf } from '../core/put'
import { lengthOf } from '../core/geometry'
import { contentsOf } from '../core/shape'
import type { Candidate, Collection, Command, Element, Field, Id, Origin, Point, Project, Seen, Value } from '../core/types'
import { find, resolve } from '../core/values'

/** One thing that Claude read, still to be accepted, corrected or refused. */
export interface Finding {
  /** The collection and the id of the entry. */
  id: string
  in: Collection
  entry: Id
  group: Group
  /** In French: what it is, without its storey when one sheet is looked at. */
  text: string
  /** The size that tells it from the others, such as « 1,50 × 1,40 m », or nothing. */
  size: string
  /** On the sheet that is looked at, in its pixels. Null when it was read on another one. */
  at: Point | null
  /** The lowest of its certainties. */
  certainty: number
  values: FoundValue[]
  /** Whether the thing itself is proposed, or only some of its values. */
  isNew: boolean
  /** What is accepted with it that has no figure: that it is there, and what a dimension measures. */
  claims: Field[]
}

export interface FoundValue {
  field: Field
  /** In French. */
  label: string
  value: number
  unit: 'm' | 'deg' | 'count'
  certainty: number
  /** As it is written on the sheet. Null when it was measured there. */
  text: string | null
  /** Claude gave it for a request, and not from a sheet. */
  isAsked: boolean
  /** What else was found for it, on this sheet or on another one. */
  others: OtherValue[]
}

export interface OtherValue {
  value: number
  /** In French: where it was found. */
  from: string
  origin: Origin
}

export const GROUPS = ['levels', 'walls', 'openings', 'rooms', 'stairs', 'others', 'dimensions'] as const
export type Group = typeof GROUPS[number]
export const GROUP_NAMES: Record<Group, string> = {
  levels: 'Niveaux et épaisseurs', walls: 'Murs', openings: 'Portes et fenêtres', rooms: 'Pièces', stairs: 'Escaliers', others: 'Autres éléments', dimensions: 'Cotes lues',
}
const GROUP_OF: Partial<Record<Element['type'], Group>> = { wall: 'walls', opening: 'openings', room: 'rooms', limit: 'rooms', stair: 'stairs' }

/** What one sheet brought, or the requests made to Claude with null, and that the architect has not seen yet. The least certain first. */
export function findingsOf(project: Project, sheet: Id | null): Finding[] {
  const findings: Finding[] = []
  const isFrom = (origin: Origin) => (sheet === null ? origin.kind === 'request' : 'sheet' in origin && origin.sheet === sheet)
  for (const collection of ['levels', 'globals', 'assemblies', 'elements', 'dimensions'] as const) {
    for (const entry of Object.values(project[collection]) as Array<{ id: Id; seen?: Seen; elevation?: Value; value?: Value | number }>) {
      const isSeen = entry.seen?.status === 'proposed' && isFrom(entry.seen.origin)
      const all: Array<{ at: Field; param: unknown }> = collection === 'levels' ? [{ at: ['elevation'], param: entry.elevation }]
        : collection === 'globals' ? [{ at: ['value'], param: entry.value }] : contentsOf(collection, entry).values
      const proposed = all.flatMap(({ at, param }) => {
        const value = param as Value
        return value.status === 'proposed' && isFrom(value.origin) ? [{ at, value }] : []
      })
      if (!isSeen && proposed.length === 0) continue
      const values = proposed.map(({ at, value }): FoundValue => ({
        field: at, label: capital(labelOf(collection, at)), value: value.value, certainty: value.certainty, unit: unitOf(at),
        text: value.origin.kind === 'written' ? value.origin.text ?? null : null, isAsked: value.origin.kind === 'request',
        others: othersOf(project, value.value, value.candidates ?? []),
      }))
      const origin = isSeen ? entry.seen!.origin : proposed[0]!.value.origin
      findings.push({
        id: `${collection}:${entry.id}`, in: collection, entry: entry.id, values, isNew: isSeen, claims: isSeen ? claimsOf(project, collection, entry.id) : [],
        group: collection === 'elements' ? GROUP_OF[project.elements[entry.id]!.type] ?? 'others' : collection === 'dimensions' ? 'dimensions' : 'levels',
        ...saidOf(project, collection, entry.id, sheet !== null, values[0]), at: 'at' in origin ? origin.at ?? null : null,
        certainty: Math.min(...values.map(({ certainty }) => certainty), isSeen && entry.seen!.status === 'proposed' ? entry.seen!.certainty : 1),
      })
    }
  }
  return findings.sort((a, b) => a.certainty - b.certainty || GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group))
}

const unitOf = ([first]: Field): FoundValue['unit'] => (first === 'risers' ? 'count' : first === 'slopes' ? 'deg' : 'm')

function labelOf(collection: Collection, at: Field): string {
  if (collection === 'globals') return 'valeur'
  // The sides of a roof are counted from the first point of its outline.
  if (at[0] === 'slopes') return `pente du côté ${Number(at[1]) + 1}`
  return at[0] === 'offset' ? 'décalage' : fieldName(at)
}

/** Each other figure once. */
const othersOf = (project: Project, value: number, candidates: readonly Candidate[]): OtherValue[] =>
  candidates.filter((one, i) => one.value !== value && candidates.findIndex((other) => other.value === one.value) === i)
    .map(({ value, origin }) => ({ value, origin, from: originText(project, [origin]) }))

function claimsOf(project: Project, collection: Collection, id: Id): Field[] {
  const measures = collection === 'dimensions' ? project.dimensions[id]!.measures : undefined
  const isTied = measures !== undefined && 'between' in measures && measures.between?.seen?.status === 'proposed'
  return [['seen'], ...(isTied ? [['measures', 'between', 'seen']] : [])]
}

function saidOf(project: Project, collection: Collection, id: Id, isOneSheet: boolean, first: FoundValue | undefined): Pick<Finding, 'text' | 'size'> {
  if (collection === 'elements') {
    const element = project.elements[id]!
    const name = capital(nounOf(element).one)
    const short = element.type === 'wall' ? find(project.assemblies, element.assembly)?.name ?? name : element.name ? `${name} ${quoted(element.name)}` : name
    return { text: isOneSheet ? short : capital(elementName(project, element)), size: sizeOf(project, element) }
  }
  if (collection !== 'dimensions') return { text: collection === 'assemblies' ? `Épaisseur ${quoted(project.assemblies[id]!.name)}` : capital(entryName(project, collection, id)), size: first ? metres(first.value) : '' }
  const { value, measures } = project.dimensions[id]!
  const level = (one: Id) => find(project.levels, one)?.name ?? ''
  return { text: measures.kind === 'levels' ? `Hauteur entre ${level(measures.from)} et ${level(measures.to)}` : measures.kind === 'chain' ? 'Cote totale' : 'Cote', size: metres(value) }
}

function sizeOf(project: Project, element: Element): string {
  if (element.type === 'wall') {
    const length = lengthOf(element.path)
    // Nobody wrote the length of a curve.
    return metres(element.path.bulges ? Math.round(length * 100) / 100 : length)
  }
  const sizes = element.type === 'opening' ? [element.width, element.height] : element.type === 'stair' ? [element.width] : []
  const given = sizes.flatMap((size) => resolve(project, size) ?? [])
  return given.length > 0 ? `${given.map(decimal).join(' × ')} m` : ''
}

/** One step to undo for all of them. */
export const accepted = (findings: readonly Finding[]): Command[] => [{
  do: 'accept',
  values: findings.flatMap(({ in: collection, entry, values, claims }) => [...claims, ...values.map(({ field }) => field)].map((field) => ({ in: collection, id: entry, field }))),
}]

/** Takes away what Claude proposed. Something that was there before keeps its place, and the value is unknown again, with what other sheets say of it. */
export function rejected(project: Project, findings: readonly Finding[]): Command[] {
  const gone = new Set(findings.flatMap(({ in: collection, entry, isNew }) => (isNew ? [`${collection}:${entry}`] : [])))
  // An opening goes with its wall, and a total with its parts.
  const isHeld = (element: Element) => element.type === 'opening' && gone.has(`elements:${element.wall}`)
  const openings = Object.values(project.elements).filter((element) => isHeld(element) || (element.type === 'opening' && gone.has(`elements:${element.id}`)))
  const held = new Set(openings.map(({ id }) => `elements:${id}`))
  const isTotal = ({ measures }: Project['dimensions'][Id]) => measures.kind === 'chain' && measures.parts.some((part) => gone.has(`dimensions:${part}`))
  for (let before = -1; before !== gone.size;) {
    before = gone.size
    for (const dimension of Object.values(project.dimensions)) if (isTotal(dimension)) gone.add(`dimensions:${dimension.id}`)
  }
  const totals = Object.values(project.dimensions).filter(({ id }) => gone.has(`dimensions:${id}`)).sort((a, b) => depthOf(project, b.id) - depthOf(project, a.id))
  return [
    ...openings.map(({ id }): Command => ({ do: 'remove', from: 'elements', id })),
    ...totals.map(({ id }): Command => ({ do: 'remove', from: 'dimensions', id })),
    ...findings.flatMap(({ id, in: collection, entry, isNew, values }): Command[] => {
      if (isNew) return collection === 'dimensions' || held.has(id) ? [] : [{ do: 'remove', from: collection, id: entry }]
      return held.has(id) ? [] : values.map(({ field }) => ({ do: 'set', in: collection, id: entry, field, to: withoutSheet(fieldOf(project[collection][entry], field) as Value) }))
    }),
  ]
}

function withoutSheet(value: Value): Value {
  const sheetOf = (origin: Origin | undefined) => (origin && 'sheet' in origin ? origin.sheet : undefined)
  const refused = value.status === 'proposed' ? sheetOf(value.origin) : undefined
  const left = value.status === 'confirmed' ? [] : (value.candidates ?? []).filter(({ origin }) => refused !== undefined && sheetOf(origin) !== undefined && sheetOf(origin) !== refused)
  return { status: 'unknown', ...(left.length > 0 && { candidates: left }) }
}

const depthOf = (project: Project, id: Id): number => {
  const measures = find(project.dimensions, id)?.measures
  return measures?.kind === 'chain' ? 1 + Math.max(0, ...measures.parts.map((part) => depthOf(project, part))) : 0
}

/** The architect's own figure in the place of the one that was read, or the other one that was found, and the rest accepted. */
export function corrected(finding: Finding, field: Field, value: number, origin: Origin = { kind: 'architect' }): Command[] {
  const others = finding.values.filter((one) => one.field.join() !== field.join())
  const rest = accepted([{ ...finding, values: others }])[0]!
  return [
    { do: 'set', in: finding.in, id: finding.entry, field, to: { status: 'confirmed', value, origin } },
    ...(rest.do === 'accept' && rest.values.length > 0 ? [rest] : []),
  ]
}
