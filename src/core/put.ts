import { FORBIDDEN_NAMES, isObject, RULES } from './check'
import type { Draft } from './draft'
import { capital, collectionNoun, elementName, entryName, fieldName, list, quoted, the } from './french'
import { usersOf } from './links'
import { contentsOf, inspectData, inspectSettings } from './shape'
import type { Inspection } from './shape'
import type { Author, Collection, Element, Field, Id, Opening, Project, Settings } from './types'
import { find } from './values'

/** A command that cannot be applied. The message is the French reason. */
export class Refused extends Error {}

export function refuse(reason: string): never {
  throw new Refused(reason)
}

export function entryOf(project: Project, collection: Collection, id: Id): { id: Id } {
  const entries: Record<Id, { id: Id }> = project[collection]
  return find(entries, id) ?? refuse(`${capital(the(collectionNoun(collection)))} ${quoted(id)} n'existe pas.`)
}

/** Adds or replaces an entry after checking everything that it touches. */
export function put(draft: Draft, collection: Collection, id: Id, data: unknown, author: Author): void {
  const { project } = draft
  const inspection = inspectData(collection, data)
  if (inspection.problem) refuse(`${capital(inspection.problem)}.`)
  const entry = structuredClone(data) as { id: Id }
  const before = find<{ id: Id }>(project[collection], id)
  checkRights(author, before && contentsOf(collection, before), inspection)
  checkRefs(project, collection, id, inspection)

  draft.write(collection, id, entry)
  checkGlobals(project, inspection, collection, id)
  if (collection === 'globals' && before) checkFollowers(project, id)
  if (collection === 'elements') keepOpeningsWithWall(draft, entry as Element, before as Element | undefined)
}

export function putSettings(draft: Draft, settings: unknown, author: Author): void {
  const { project } = draft
  const inspection = inspectSettings(settings)
  if (inspection.problem) refuse(`${capital(inspection.problem)}.`)
  checkRights(author, inspectSettings(project.settings), inspection)
  checkRefs(project, undefined, '', inspection)
  project.settings = structuredClone(settings) as Settings
}

export function remove(draft: Draft, collection: Collection, id: Id, author: Author): void {
  const { project } = draft
  if (collection === 'sheets' && author !== 'architect') refuse("Seul l'architecte peut supprimer une feuille.")
  entryOf(project, collection, id)
  if (collection === 'elements') {
    // Only openings refer to an element, and they disappear with their wall.
    for (const opening of openingsOf(project, id)) draft.delete('elements', opening.id)
  } else {
    const users = [...new Set(usersOf(project, collection, id).map((user) => entryName(project, user.in, user.id)))]
    if (inspectSettings(project.settings).refs.some((ref) => ref.in === collection && ref.id === id)) users.push('la direction du nord')
    if (users.length > 0) {
      const removed = `supprimé${collectionNoun(collection).feminine ? 'e' : ''}`
      refuse(`${capital(entryName(project, collection, id))} ne peut pas être ${removed} : ${list(users)} ${users.length > 1 ? "l'utilisent" : "l'utilise"}.`)
    }
  }
  draft.delete(collection, id)
}

/** Whether an entry and everything that depends on its values are still right. */
export function isSound(project: Project, collection: Collection, id: Id): boolean {
  const entry = find<{ id: Id }>(project[collection], id)
  if (!entry) return usersOf(project, collection, id).length === 0
  if (collection === 'elements' && !isWithItsWall(project, entry as Element)) return false
  try {
    const inspection = contentsOf(collection, entry)
    checkRefs(project, collection, id, inspection)
    checkGlobals(project, inspection, collection, id)
    if (collection === 'globals') checkFollowers(project, id)
    return true
  } catch (error) {
    if (error instanceof Refused) return false
    throw error
  }
}

/** Returns a copy of `target` with one field changed. Null or undefined removes the field, unless `keepNull`. */
export function withField(target: unknown, field: Field, to: unknown, keepNull = false): unknown {
  const [key, ...rest] = field
  if (key === undefined) return to
  if (FORBIDDEN_NAMES.has(key) || key === 'id' || key === 'type') refuse(`Le champ ${quoted(String(key))} ne peut pas être modifié.`)
  if (Array.isArray(target)) {
    if (typeof key !== 'number' || key < 0 || key > target.length) refuse(`${capital(fieldName(field))} : cette position n'existe pas.`)
    const copy = [...target]
    copy[key] = withField(target[key], rest, to, keepNull)
    return copy
  }
  if (!isObject(target)) refuse(`${capital(fieldName(field))} : ce champ n'existe pas.`)
  const inside = Object.hasOwn(target, key) ? target[key] : undefined
  const value = withField(inside, rest, to, keepNull)
  if (value !== undefined && (value !== null || keepNull)) return { ...target, [key]: value }
  const { [key]: _removed, ...others } = target
  return others
}

export function fieldOf(target: unknown, field: Field): unknown {
  return field.reduce<unknown>(
    (inside, key) => (typeof inside === 'object' && inside !== null && Object.hasOwn(inside, key) ? (inside as Record<string, unknown>)[key] : undefined),
    target,
  )
}

/** Claude proposes. Only the architect confirms a figure or is its origin. */
function checkRights(author: Author, before: Inspection | undefined, after: Inspection): void {
  if (author === 'architect') return
  const place = ({ at, data }: Inspection['claims'][number]) => `${at.join('.')}=${JSON.stringify(data)}`
  const unchanged = new Set(before?.claims.map(place))
  for (const claim of after.claims) {
    if (unchanged.has(place(claim))) continue
    const name = capital(fieldName(claim.at))
    if (claim.data.status === 'confirmed') refuse(`${name} : Claude peut proposer une valeur, mais seul l'architecte la confirme.`)
    if (claim.data.origin?.kind === 'architect') refuse(`${name} : Claude ne peut pas donner une valeur au nom de l'architecte.`)
  }
}

function checkRefs(project: Project, collection: Collection | undefined, id: Id, { refs }: Inspection): void {
  for (const ref of refs) {
    if (ref.type === 'wall' && !find(project.elements, ref.id)) refuse(`Le mur ${quoted(ref.id)} n'existe pas.`)
    const target = entryOf(project, ref.in, ref.id)
    if (ref.in === collection && ref.id === id) refuse(`${capital(entryName(project, collection, id))} ne peut pas se citer.`)
    if (ref.type && (target as Element).type !== ref.type) {
      refuse(`${capital(elementName(project, target as Element))} ne peut pas porter une ouverture : il faut un mur.`)
    }
  }
}

function checkGlobals(project: Project, { values }: Inspection, collection: Collection, id: Id): void {
  for (const { at, param, rule } of values) {
    const global = 'global' in param ? find(project.globals, param.global) : undefined
    if (!global) continue
    const { unit, accepts, needs } = RULES[rule]
    const isRight = global.value.status === 'unknown' || accepts(global.value.value)
    if (global.unit === unit && isRight) continue
    const problem = global.unit === unit ? needs : 'son unité ne convient pas'
    refuse(`${quoted(global.name)} ne convient pas pour ${entryName(project, collection, id)} (${fieldName(at)}) : ${problem}.`)
  }
}

function checkFollowers(project: Project, global: Id): void {
  for (const user of usersOf(project, 'globals', global)) {
    checkGlobals(project, contentsOf(user.in, entryOf(project, user.in, user.id)), user.in, user.id)
  }
}

function openingsOf(project: Project, wall: Id): Opening[] {
  return Object.values(project.elements).filter((element) => element.type === 'opening' && element.wall === wall) as Opening[]
}

function isWithItsWall(project: Project, element: Element): boolean {
  if (element.type === 'opening') return project.elements[element.wall]?.storey === element.storey
  return element.type !== 'wall' || openingsOf(project, element.id).every((opening) => opening.storey === element.storey)
}

function keepOpeningsWithWall(draft: Draft, changed: Element, before: Element | undefined): void {
  if (changed.type === 'opening' && !isWithItsWall(draft.project, changed)) refuse('Une ouverture est au même étage que son mur.')
  if (changed.type !== 'wall' || !before || before.storey === changed.storey) return
  for (const opening of openingsOf(draft.project, changed.id)) {
    draft.write('elements', opening.id, { ...opening, storey: changed.storey } as Opening)
  }
}
