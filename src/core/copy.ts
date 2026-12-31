import type { Draft } from './draft'
import { elementName, quoted } from './french'
import { put, refuse, withField } from './put'
import { contentsOf } from './shape'
import type { Author, Element, Id, Project, Value } from './types'
import { byId, find, known } from './values'

/** Repeats every element of a storey on another one, at the matching levels. */
export function copyStorey(draft: Draft, from: Id, to: Id, ids: Record<Id, Id>, author: Author): void {
  const { project } = draft
  const source = find(project.storeys, from) ?? refuse(`L'étage ${quoted(from)} n'existe pas.`)
  const target = find(project.storeys, to) ?? refuse(`L'étage ${quoted(to)} n'existe pas.`)
  if (source === target) refuse('Un étage ne peut pas être copié sur lui-même.')

  const originals = Object.values(project.elements).filter((element) => element.storey === from).sort(byId)
  const extra = Object.keys(ids).find((id) => find(project.elements, id)?.storey !== from)
  if (extra !== undefined) refuse(`L'élément ${quoted(extra)} n'est pas à l'étage ${quoted(source.name)}.`)
  if (new Set(Object.values(ids)).size !== Object.keys(ids).length) refuse('Deux copies ont le même identifiant.')

  const isOpening = (element: Element) => element.type === 'opening'
  for (const original of [...originals.filter((e) => !isOpening(e)), ...originals.filter(isOpening)]) {
    const id = find(ids, original.id) ?? refuse(`Il manque l'identifiant de la copie de ${elementName(project, original)}.`)
    if (Object.hasOwn(project.elements, id)) refuse(`L'identifiant ${quoted(id)} est déjà utilisé.`)
    let copy: unknown = { ...original, id, storey: to }
    if (original.type === 'opening') copy = { ...original, id, storey: to, wall: ids[original.wall] }
    // The area was printed for the original storey only.
    if (original.type === 'room') copy = withField(copy, ['printedArea'], undefined)
    for (const key of ['base', 'top', 'from', 'to'] as const) {
      const height = (original as Partial<Record<typeof key, { level: Id }>>)[key]
      if (height) copy = withField(copy, [key, 'level'], matchingLevel(project, source, target, height.level))
    }
    if (author !== 'architect') copy = asProposal(original, copy)
    put(draft, 'elements', id, copy, author)
  }
}

/** The level that plays the same part for the target storey: its own level, or the next one above or below. */
function matchingLevel(project: Project, source: { level: Id; order: number }, target: { level: Id; order: number }, level: Id): Id {
  if (level === source.level) return target.level
  const storeys = Object.values(project.storeys)
  const own = storeys.find((storey) => storey.level === level)
  const twin = own && storeys.find((storey) => storey.order === own.order + target.order - source.order)
  if (twin) return twin.level

  const sorted = Object.values(project.levels)
    .flatMap(({ id, elevation }) => { const height = known(elevation); return height === undefined ? [] : [{ id, height }] })
    .sort((a, b) => a.height - b.height)
  const rank = (id: Id) => sorted.findIndex((entry) => entry.id === id)
  const step = rank(level) - rank(source.level)
  const found = [level, source.level, target.level].every((id) => rank(id) >= 0) && Math.abs(step) === 1
    ? sorted[rank(target.level) + step]
    : undefined
  return found?.id ?? refuse(
    `Le niveau ${quoted(project.levels[level]?.name ?? level)} n'a pas d'équivalent pour l'étage copié : ajoutez d'abord ce niveau.`,
  )
}

/** What Claude copies has to be accepted again, as everything it writes. */
function asProposal(original: Element, copy: unknown): unknown {
  let result = copy
  for (const { at, param } of contentsOf('elements', original).values) {
    if ('global' in param || param.status !== 'confirmed') continue
    if (param.origin.kind === 'architect') {
      refuse("Claude ne peut pas copier des valeurs données par l'architecte. Copiez l'étage dans l'application.")
    }
    const proposal: Value = { status: 'proposed', value: param.value, origin: param.origin, certainty: 1 }
    result = withField(result, at, proposal)
  }
  return result
}
