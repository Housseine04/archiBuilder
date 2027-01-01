import { originText } from '../core/origins'
import { fieldOf } from '../core/put'
import { capital, collectionNoun, decimal, elementName, entryName, fieldName, list, metres, nounOf, of, quoted } from '../core/french'
import { lengthOf } from '../core/geometry'
import { COLLECTIONS } from '../core/links'
import { formerOf, removedOf, replacedAt } from '../core/replaced'
import { contentsOf } from '../core/shape'
import type { Candidate, Collection, Command, Element, Field, Id, Origin, Point, Project, Seen, Value } from '../core/types'
import { find, known, resolve } from '../core/values'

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
  /** What Claude did, for a request, to something that was already there, or that can hold no proposal of its own. */
  change: 'added' | 'changed' | 'removed' | null
  /** The openings that Claude removed with their wall. */
  with: readonly Id[]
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
  for (const collection of COLLECTIONS) {
    for (const entry of Object.values(project[collection]) as Array<{ id: Id; seen?: Seen; elevation?: Value; value?: Value | number }>) {
      const isSeen = entry.seen?.status === 'proposed' && isFrom(entry.seen.origin)
      const all: Array<{ at: Field; param: unknown }> = collection === 'levels' ? [{ at: ['elevation'], param: entry.elevation }]
        : collection === 'globals' ? [{ at: ['value'], param: entry.value }] : contentsOf(collection, entry).values
      const proposed = all.flatMap(({ at, param }) => {
        const value = param as Value
        return value.status === 'proposed' && isFrom(value.origin) ? [{ at, value }] : []
      })
      const record = sheet === null ? replacedAt(project, collection, entry.id) : undefined
      if (!isSeen && proposed.length === 0 && record === undefined) continue
      const values = proposed.map(({ at, value }): FoundValue => ({
        field: at, label: capital(labelOf(collection, at)), value: value.value, certainty: value.certainty, unit: unitOf(at),
        text: value.origin.kind === 'written' ? value.origin.text ?? null : null, isAsked: value.origin.kind === 'request',
        others: othersOf(project, value.value, value.candidates ?? []),
      }))
      const origin = isSeen ? entry.seen!.origin : proposed[0]?.value.origin
      findings.push({
        id: `${collection}:${entry.id}`, in: collection, entry: entry.id, values, isNew: isSeen, claims: isSeen ? claimsOf(project, collection, entry.id) : [], change: record === undefined ? null : record === null ? 'added' : 'changed', with: [],
        group: collection === 'elements' ? groupOf(project.elements[entry.id]!) : collection === 'dimensions' ? 'dimensions' : 'levels',
        ...saidOf(project, collection, entry.id, sheet !== null, values[0]), ...(record !== undefined && { text: changeOf(project, collection, entry.id) }),
        at: origin && 'at' in origin ? origin.at ?? null : null,
        certainty: Math.min(...values.map(({ certainty }) => certainty), isSeen && entry.seen!.status === 'proposed' ? entry.seen!.certainty : 1),
      })
    }
  }
  return [...findings, ...(sheet === null ? removals(project) : [])].sort((a, b) => a.certainty - b.certainty || GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group))
}

const groupOf = ({ type }: Element) => GROUP_OF[type] ?? 'others'

/** What Claude took away. An opening is counted with its wall. */
function removals(project: Project): Finding[] {
  const removed = removedOf(project)
  const withOf = (wall: Id) => removed.flatMap((one) => (one.type === 'opening' && one.wall === wall ? [one.id] : []))
  const isWithWall = (element: Element) => element.type === 'opening' && removed.some(({ id }) => id === element.wall)
  const others = (['finishes', 'sections'] as const).flatMap((collection) =>
    Object.keys(project.replaced ?? {}).flatMap((key) => {
      const id = key.slice(collection.length + 1)
      return key.startsWith(`${collection}/`) && !find<{ id: Id }>(project[collection], id) ? [{ collection, id }] : []
    }))
  const removal = (collection: Collection, id: Id, more: Partial<Finding>): Finding => ({
    id: `${collection}:${id}`, in: collection, entry: id, group: 'others', text: changeOf(project, collection, id), size: '', at: null, certainty: 1, values: [],
    isNew: false, claims: [], change: 'removed', with: [], ...more,
  })
  return [
    ...removed.filter((element) => !isWithWall(element)).map((element) => removal('elements', element.id, { group: groupOf(element), size: sizeOf(project, element), with: withOf(element.id) })),
    ...others.map(({ collection, id }) => removal(collection, id, {})),
  ]
}

/** « Changement de la porte « Entrée » : largeur (0,90 m avant) et emplacement ». */
function changeOf(project: Project, collection: Collection, id: Id): string {
  const record = replacedAt(project, collection, id)
  if (!record) return `Ajout ${of(entryName(project, collection, id))}`
  if (!find<{ id: Id }>(project[collection], id)) {
    return `Suppression ${of(entryName({ ...project, [collection]: { ...project[collection], [id]: formerOf(project, collection, id) } }, collection, id))}`
  }
  const unit = collection === 'globals' ? project.globals[id]!.unit : null
  const fields = Object.entries(record).filter(([field]) => field !== 'seen').map(([field, before]) => {
    const was = typeof before === 'string' && field === 'name' ? quoted(before) : wasOf(before, field === 'risers' ? 'count' : unit)
    return `${fieldName([field])}${was && ` (${was} avant)`}`
  })
  return `Changement ${of(entryName(project, collection, id))} : ${list(fields)}`
}

function wasOf(before: unknown, unit: FoundValue['unit'] | null): string {
  if (typeof before === 'number') return decimal(before)
  const value = (before as Partial<Value> | null)?.status && known(before as Value)
  return typeof value !== 'number' ? '' : unit === 'count' ? String(value) : unit === 'deg' ? `${String(value).replace('.', ',')}°` : metres(value)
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
  if (collection !== 'dimensions') return { text: collection === 'assemblies' ? `Épaisseur ${quoted(project.assemblies[id]!.name)}` : `${capital(collectionNoun(collection).one)} ${quoted((project[collection] as Record<Id, { name: string }>)[id]!.name)}`, size: first ? metres(first.value) : '' }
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
export function accepted(findings: readonly Finding[]): Command[] {
  const values = findings.flatMap(({ in: collection, entry, values, claims }) =>
    [...claims, ...values.map(({ field }) => field)].map((field) => ({ in: collection, id: entry, field })))
  return [...(values.length > 0 ? [{ do: 'accept' as const, values }] : []), ...findings.flatMap((finding) => reviewed(finding, true))]
}

/** Ends a change with all that went with it: a wall comes back before its openings. */
const reviewed = ({ in: collection, entry, change, with: openings }: Finding, keep: boolean): Command[] =>
  (change === null ? [] : [entry, ...openings].map((id) => ({ do: 'review', in: collection, id, keep })))

/** What comes back first is what the others need. */
const NEEDED: readonly Collection[] = ['finishes', 'levels', 'globals', 'assemblies', 'storeys', 'elements', 'sections', 'elevations']
const byNeed = (a: Finding, b: Finding) => NEEDED.indexOf(a.in) - NEEDED.indexOf(b.in) || Number(b.group === 'walls') - Number(a.group === 'walls')

/** Takes away what Claude proposed. What it changed or removed is as before again. Something that had a value that nobody knew keeps its place, and the value is unknown again, with what other sheets say of it. */
export function rejected(now: Project, findings: readonly Finding[]): Command[] {
  const back = findings.filter(({ change }) => change === 'changed' || change === 'removed').sort(byNeed)
  const isNewOnly = ({ isNew, change }: Finding) => isNew && change === null
  const project = back.reduce((state, { in: collection, entry }) => ({ ...state, [collection]: { ...state[collection], [entry]: formerOf(now, collection, entry) } }), now)
  const gone = new Set(findings.flatMap((finding) => (isNewOnly(finding) ? [finding.id] : [])))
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
    ...back.flatMap((finding) => reviewed(finding, false)),
    ...openings.map(({ id }): Command => ({ do: 'remove', from: 'elements', id })),
    ...totals.map(({ id }): Command => ({ do: 'remove', from: 'dimensions', id })),
    ...findings.flatMap((finding): Command[] => {
      const { id, in: collection, entry, values } = finding
      if (isNewOnly(finding)) return collection === 'dimensions' || held.has(id) ? [] : [{ do: 'remove', from: collection, id: entry }]
      const cameBack = replacedAt(now, collection, entry) ?? {}
      return held.has(id) ? [] : values.filter(({ field }) => !Object.hasOwn(cameBack, String(field[0]))).map(({ field }) => ({ do: 'set', in: collection, id: entry, field, to: withoutSheet(fieldOf(project[collection][entry], field) as Value) }))
    }),
    ...findings.filter(({ change }) => change === 'added').sort(byNeed).reverse().flatMap((finding) => reviewed(finding, false)),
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
  return [
    { do: 'set', in: finding.in, id: finding.entry, field, to: { status: 'confirmed', value, origin } },
    ...accepted([{ ...finding, values: finding.values.filter((one) => one.field.join() !== field.join()) }]),
  ]
}
