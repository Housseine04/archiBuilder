import type { Draft } from './draft'
import { elementName, quoted } from './french'
import { fieldOf, put, refuse, withField } from './put'
import { contentsOf } from './shape'
import type { Author, Element, Field, Height, Id, Project, Storey, Value } from './types'
import { byId, differ, find, known } from './values'

/** Where elements keep their heights. */
const HEIGHTS: readonly Field[] = [['base'], ['top'], ['from'], ['to'], ['sillAt'], ['headAt'], ['upper', 'from']]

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

  // An opening comes after its wall, and a railing after its stair.
  const isHeld = (element: Element) => element.type === 'opening' || element.type === 'railing'
  for (const original of [...originals.filter((e) => !isHeld(e)), ...originals.filter(isHeld)]) {
    const id = find(ids, original.id) ?? refuse(`Il manque l'identifiant de la copie de ${elementName(project, original)}.`)
    if (Object.hasOwn(project.elements, id)) refuse(`L'identifiant ${quoted(id)} est déjà utilisé.`)
    let copy: unknown = { ...original, id, storey: to }
    if (original.type === 'opening') copy = { ...original, id, storey: to, wall: ids[original.wall] }
    // The copy of a railing follows the copy of its stair. That of another storey has no steps here.
    if (original.type === 'railing' && original.stair !== undefined) copy = withField(copy, ['stair'], find(ids, original.stair))
    // The area was printed for the original storey only.
    if (original.type === 'room') copy = withField(copy, ['printedArea'], undefined)
    for (const field of HEIGHTS) {
      const height = fieldOf(original, field) as Height | undefined
      if (height) copy = withField(copy, [...field, 'level'], matchingLevel(project, source, target, height.level))
    }
    if (author !== 'architect') copy = asProposal(project, original, copy)
    put(draft, 'elements', id, copy, author, original)
  }
}

/**
 * The level that plays the same part for the target storey: that of the matching storey, or the one at the same height above it.
 * Any other level would only be a guess, so it is refused.
 */
function matchingLevel(project: Project, source: Storey, target: Storey, level: Id): Id {
  if (level === source.level) return target.level
  const storeys = Object.values(project.storeys)
  const own = storeys.find((storey) => storey.level === level)
  const twin = own && storeys.find((storey) => storey.order === own.order + target.order - source.order)
  if (twin) return twin.level

  const heightOf = (id: Id) => known(find(project.levels, id)?.elevation)
  const [height, from, to] = [heightOf(level), heightOf(source.level), heightOf(target.level)]
  const asFar = height === undefined || from === undefined || to === undefined ? [] : Object.keys(project.levels).filter((id) => {
    const other = heightOf(id)
    return other !== undefined && !differ(other - to, height - from, 0)
  })
  if (asFar.length === 1 && asFar[0]) return asFar[0]
  refuse(`Le niveau ${quoted(find(project.levels, level)?.name ?? level)} n'a pas d'équivalent certain pour l'étage copié : ajoutez d'abord ce niveau, ou un étage sur le niveau qui convient.`)
}

/** What Claude copies has to be accepted again, as everything it writes. */
function asProposal(project: Project, original: Element, copy: unknown): unknown {
  let result = copy
  for (const { at, param } of contentsOf('elements', original).values) {
    const value = 'global' in param ? find(project.globals, param.global)?.value : param
    if (value?.status !== 'confirmed') continue
    if ('global' in param || value.origin.kind === 'architect') {
      refuse("Claude ne peut pas copier des valeurs données par l'architecte. Copiez l'étage dans l'application.")
    }
    const proposal: Value = { status: 'proposed', value: value.value, origin: value.origin, certainty: 1 }
    result = withField(result, at, proposal)
  }
  return result
}
