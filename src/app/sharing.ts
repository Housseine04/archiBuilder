import { contentsOf } from '../core/shape'
import type { Element, Field, GlobalValue, Id, Param, Project, Value } from '../core/types'
import { find } from '../core/values'

export const given = (value: number): Value => ({ status: 'confirmed', value, origin: { kind: 'architect' } })

/** Who follows what in a project. Every field asks for it, so it is read once. */
const indexes = new WeakMap<Project, Map<string, Element[]>>()

function followersOf(project: Project): Map<string, Element[]> {
  const kept = indexes.get(project)
  if (kept) return kept
  const refsOf = (kind: 'elements' | 'assemblies', entry: object) => contentsOf(kind, entry).refs.map((ref) => `${ref.in}/${ref.id}`)
  const within = new Map(Object.values(project.assemblies).map((assembly) => [`assemblies/${assembly.id}`, refsOf('assemblies', assembly)]))
  const found = new Map<string, Element[]>()
  for (const element of Object.values(project.elements)) {
    const own = refsOf('elements', element)
    for (const ref of new Set([...own, ...own.flatMap((ref) => within.get(ref) ?? [])])) found.set(ref, [...(found.get(ref) ?? []), element])
  }
  indexes.set(project, found)
  return found
}

/** The elements that follow a shared value, a level or a composition, directly or through their composition. */
export const followers = (project: Project, collection: 'globals' | 'levels' | 'assemblies', id: Id): Element[] =>
  followersOf(project).get(`${collection}/${id}`) ?? []

/** How many elements follow it, in a list where everything is shared. */
export const counted = (count: number) => (count === 0 ? 'aucun élément' : count === 1 ? '1 élément' : `${count} éléments`)
/** The same beside the values of one element. Levels are masculine in French, values are not. */
export const sharedBy = (count: number, isLevel = false) => (count > 1 ? `${isLevel ? 'partagé' : 'partagée'} par ${count} éléments` : 'pour ce seul élément')

const kindOf = (element: Element) => (element.type === 'opening' ? element.kind : element.type)
const sameField = (a: Field, b: Field) => a.length === b.length && a.every((key, i) => key === b[i])

/** The shared value that most elements of the same kind follow at this place, to go back to it. */
export function usualGlobal(project: Project, element: Element, field: Field): GlobalValue | null {
  const counts = new Map<Id, number>()
  const levelOf = (one: Element) => (field.at(-1) === 'offset' ? (one as unknown as Record<string, { level: Id }>)[String(field[0])]?.level : undefined)
  for (const other of Object.values(project.elements)) {
    if (other.id === element.id || kindOf(other) !== kindOf(element) || levelOf(other) !== levelOf(element)) continue
    for (const { at, param } of contentsOf('elements', other).values) {
      if ('global' in param && sameField(at, field)) counts.set(param.global, (counts.get(param.global) ?? 0) + 1)
    }
  }
  const [best] = [...counts].sort((a, b) => b[1] - a[1])
  return best ? (find(project.globals, best[0]) ?? null) : null
}

export const isShared = (param: Param): param is { global: Id } => 'global' in param
