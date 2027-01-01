import { capital, elementName, entryName, fieldName, metres } from '../core/french'
import { contentsOf } from '../core/shape'
import type { Collection, Command, Element, Field, Id, Origin, Point, Project, Seen, Value } from '../core/types'
import { find } from '../core/values'

/** One thing that Claude read, still to be accepted, corrected or refused. */
export interface Finding {
  /** The collection and the id of the entry. */
  id: string
  in: Collection
  entry: Id
  group: Group
  /** In French: what it is. */
  text: string
  /** On the sheet that is looked at, in its pixels. Null when it was read on another one. */
  at: Point | null
  /** The lowest of its certainties. */
  certainty: number
  values: FoundValue[]
  /** Whether the thing itself is proposed, or only some of its values. */
  isNew: boolean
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
}

export const GROUPS = ['levels', 'walls', 'openings', 'rooms', 'stairs', 'others', 'dimensions'] as const
export type Group = typeof GROUPS[number]
export const GROUP_NAMES: Record<Group, string> = {
  levels: 'Niveaux et épaisseurs', walls: 'Murs', openings: 'Portes et fenêtres', rooms: 'Pièces', stairs: 'Escaliers', others: 'Autres éléments', dimensions: 'Cotes lues',
}
const GROUP_OF: Partial<Record<Element['type'], Group>> = { wall: 'walls', opening: 'openings', room: 'rooms', stair: 'stairs' }

/** What one sheet brought and that the architect has not seen yet, the least certain first. */
export function findingsOf(project: Project, sheet: Id): Finding[] {
  const findings: Finding[] = []
  const isFrom = (origin: Origin) => 'sheet' in origin && origin.sheet === sheet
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
        field: at, label: capital(at[0] === 'offset' ? 'décalage' : labelOf(collection, at)), value: value.value, certainty: value.certainty, unit: at[0] === 'risers' ? 'count' : 'm',
        text: value.origin.kind === 'written' ? value.origin.text ?? null : null,
      }))
      const origin = isSeen ? entry.seen!.origin : proposed[0]!.value.origin
      findings.push({
        id: `${collection}:${entry.id}`, in: collection, entry: entry.id, values, isNew: isSeen,
        group: collection === 'elements' ? GROUP_OF[project.elements[entry.id]!.type] ?? 'others' : collection === 'dimensions' ? 'dimensions' : 'levels',
        text: capital(nameOf(project, collection, entry.id)), at: 'at' in origin ? origin.at ?? null : null,
        certainty: Math.min(...values.map(({ certainty }) => certainty), isSeen && entry.seen!.status === 'proposed' ? entry.seen!.certainty : 1),
      })
    }
  }
  return findings.sort((a, b) => a.certainty - b.certainty || GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group))
}

const labelOf = (collection: Collection, at: Field) => (collection === 'globals' ? 'valeur' : fieldName(at))

function nameOf(project: Project, collection: Collection, id: Id): string {
  if (collection === 'elements') return elementName(project, project.elements[id]!)
  if (collection !== 'dimensions') return entryName(project, collection, id)
  const { value, measures } = project.dimensions[id]!
  const level = (one: Id) => find(project.levels, one)?.name ?? ''
  return measures.kind === 'levels' ? `hauteur de ${metres(value)} entre ${level(measures.from)} et ${level(measures.to)}` : `cote de ${metres(value)}`
}

/** One step to undo for all of them. */
export const accepted = (findings: readonly Finding[]): Command[] => [{
  do: 'accept',
  values: findings.flatMap(({ in: collection, entry, values, isNew }) => [...(isNew ? [['seen']] : []), ...values.map(({ field }) => field)].map((field) => ({ in: collection, id: entry, field }))),
}]

/** Takes away what Claude proposed. Something that was there before keeps its place, and the value is unknown again. */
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
      return held.has(id) ? [] : values.map(({ field }) => ({ do: 'set', in: collection, id: entry, field, to: { status: 'unknown' } }))
    }),
  ]
}

const depthOf = (project: Project, id: Id): number => {
  const measures = find(project.dimensions, id)?.measures
  return measures?.kind === 'chain' ? 1 + Math.max(0, ...measures.parts.map((part) => depthOf(project, part))) : 0
}

/** The architect's own figure in the place of the one that was read, and the rest accepted. */
export function corrected(finding: Finding, field: Field, value: number): Command[] {
  const others = finding.values.filter((one) => one.field.join() !== field.join())
  const rest = accepted([{ ...finding, values: others }])[0]!
  return [
    { do: 'set', in: finding.in, id: finding.entry, field, to: { status: 'confirmed', value, origin: { kind: 'architect' } } },
    ...(rest.do === 'accept' && rest.values.length > 0 ? [rest] : []),
  ]
}
