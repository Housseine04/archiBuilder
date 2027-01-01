import { collectionNoun, entryName, list } from '../../core/french'
import { usersOf } from '../../core/links'
import type { Collection, Command, Element, Field, GlobalValue, Id, Project, Value } from '../../core/types'
import { find, groupBy } from '../../core/values'
import { given } from '../sharing'
import { kindsText } from './words'

export const newId = (): Id => crypto.randomUUID()

/** Null is a value that is not known yet: it becomes a question. */
export const valueOf = (value: number | null): Value => (value === null ? { status: 'unknown' } : given(value))

export const addLevel = (id: Id, name: string, elevation: number | null): Command => ({ do: 'add', to: 'levels', entry: { id, name, elevation: valueOf(elevation) } })

export const addGlobal = (id: Id, name: string, unit: GlobalValue['unit'], value: Value): Command => ({ do: 'add', to: 'globals', entry: { id, name, unit, value } })

export interface Place {
  in: 'elements' | 'assemblies'
  id: Id
}

export const giveTo = (places: readonly Place[], field: Field, to: unknown): Command[] =>
  places.map((place): Command => ({ do: 'set', ...place, field, to }))

/** Makes a shared value out of the one that stands here, which follows it from then on. */
export const share = (id: Id, name: string, unit: GlobalValue['unit'], value: Value, places: readonly Place[], field: Field): Command[] =>
  [addGlobal(id, name, unit, value), ...giveTo(places, field, { global: id })]

/** More names than this are a number. */
const MOST_NAMED = 2

/** What uses an entry: "12 fenêtres, la composition « Cloison »". Null when nothing does. */
export function usedText(project: Project, collection: Collection, id: Id): string | null {
  const users = usersOf(project, collection, id)
  const elements = users.flatMap((user): Element[] => (user.in === 'elements' ? [find(project.elements, user.id)!] : []))
  const others = [...groupBy(users.filter((user) => user.in !== 'elements'), (user) => user.in)]
  const texts = [
    ...(elements.length > 0 ? [kindsText(elements)!] : []),
    ...others.map(([kind, own]) => (own.length > MOST_NAMED ? `${own.length} ${collectionNoun(kind).many}` : list(own.map((user) => entryName(project, kind, user.id))))),
  ]
  return texts.length === 0 ? null : texts.join(', ')
}
