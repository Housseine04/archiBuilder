import { FORBIDDEN_NAMES, isObject, RULES } from './check'
import type { Draft } from './draft'
import { capital, collectionNoun, elementName, entryName, fieldName, list, quoted, settingName, the } from './french'
import { COLLECTIONS, keyOf, usersOf } from './links'
import type { Place } from './links'
import { noteChange } from './replaced'
import { contentsOf, inspectData, inspectSettings, refsOfSetting, refusalOf } from './shape'
import type { Inspection } from './shape'
import { tieProblem } from './tie'
import type { Author, Collection, Element, Field, GlobalValue, Id, Project, Room, Settings, WrittenDimension } from './types'
import { find } from './values'

/** A command that cannot be applied. The message is the French reason. */
export class Refused extends Error {}

export function refuse(reason: string): never {
  throw new Refused(reason)
}

export function entryOf(project: Project, collection: Collection, id: Id): { id: Id } {
  const entries: Record<Id, { id: Id }> = project[collection]
  return find(entries, id) ?? refuse(isMissing({ in: collection, id }))
}

const isMissing = (place: Place) => `${capital(the(collectionNoun(place.in)))} ${quoted(place.id)} n'existe pas.`

/** Adds or replaces an entry after checking everything that it touches. `copied` is the entry that a copy comes from. */
export function put(draft: Draft, collection: Collection, id: Id, data: unknown, author: Author, copied?: Element): void {
  const { project } = draft
  const before = find<{ id: Id }>(project[collection], id)
  const source = copied ?? before
  const known = source && contentsOf(collection, source)
  const inspection = inspectData(collection, data)
  const refusal = refusalOf(inspection, known)
  if (refusal) refuse(`${capital(refusal)}.`)
  const entry = structuredClone(data) as { id: Id }
  if (author !== 'architect') {
    checkReading(collection, before, entry)
    checkRights(project, known, inspection)
  }
  if (collection === 'elements') moveOpenings(draft, entry as Element, before as Element | undefined)
  if (collection === 'dimensions') checkTie(project, before as WrittenDimension | undefined, entry as WrittenDimension)
  draft.write(collection, id, entry)
  noteChange(draft, collection, before, entry, author)

  const [problem] = [
    ...problemsOf(project, collection, entry, inspection),
    ...unfitGlobals(project, newLinks(known, inspection), () => entryName(project, collection, id), 'problem'),
  ]
  if (problem) refuse(problem.reason)
  if (collection === 'globals' && before) checkFollowers(project, before as GlobalValue, entry as GlobalValue)
}

export function putSettings(draft: Draft, settings: unknown, author: Author): void {
  const { project } = draft
  const [known, inspection] = [inspectSettings(project.settings), inspectSettings(settings)]
  const refusal = refusalOf(inspection, known)
  if (refusal) refuse(`${capital(refusal)}.`)
  if (author !== 'architect') checkClaims(known, inspection)
  for (const ref of inspection.refs) entryOf(project, ref.in, ref.id)
  const [unfit] = [...unfitGlobals(project, inspection.values, ofSetting, 'sense'), ...unfitGlobals(project, newLinks(known, inspection), ofSetting, 'problem')]
  if (unfit) refuse(unfit.reason)
  project.settings = structuredClone(settings) as Settings
}

/** What follows a global value has its own limits. While its figure stays the same, it was accepted there already. */
function checkFollowers(project: Project, before: GlobalValue, after: GlobalValue): void {
  const figure = ({ value }: GlobalValue) => (value.status === 'unknown' ? undefined : value.value)
  const judge = figure(before) === figure(after) ? 'sense' : 'problem'
  const check = ({ values }: Inspection, userOf: UserName) => {
    const [unfit] = unfitGlobals(project, values.filter(({ param }) => 'global' in param && param.global === after.id), userOf, judge)
    if (unfit) refuse(unfit.reason)
  }
  for (const user of usersOf(project, 'globals', after.id)) {
    check(contentsOf(user.in, entryOf(project, user.in, user.id)), () => entryName(project, user.in, user.id))
  }
  check(inspectSettings(project.settings), ofSetting)
}

export function remove(draft: Draft, collection: Collection, id: Id, author: Author): void {
  const { project } = draft
  if (author !== 'architect' && collection === 'sheets') refuse("Seul l'architecte peut supprimer une feuille.")
  if (author !== 'architect' && collection === 'dimensions') refuse("Seul l'architecte peut supprimer une cote lue sur une feuille.")
  const entry = entryOf(project, collection, id)
  if (collection === 'elements') {
    // An opening disappears with its wall, and a railing with the stair that it follows.
    const railings = Object.values(project.elements).filter((element) => element.type === 'railing' && element.stair === id)
    for (const own of [...draft.openingsOf(id), ...railings]) drop(draft, 'elements', own, author)
  } else {
    const users = [...new Set(usersOf(project, collection, id).map((user) => entryName(project, user.in, user.id)))]
    for (const [name, setting] of Object.entries(project.settings)) {
      if (refsOfSetting(name, setting).some((ref) => ref.in === collection && ref.id === id)) users.push(settingName(name))
    }
    if (users.length > 0) {
      const removed = `supprimé${collectionNoun(collection).feminine ? 'e' : ''}`
      refuse(`${capital(entryName(project, collection, id))} ne peut pas être ${removed} : ${list(users)} ${users.length > 1 ? "l'utilisent" : "l'utilise"}.`)
    }
  }
  drop(draft, collection, entry, author)
}

function drop(draft: Draft, collection: Collection, entry: { id: Id }, author: Author): void {
  draft.delete(collection, entry.id)
  noteChange(draft, collection, entry, undefined, author)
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

/** What Claude read on a sheet stays as it was read, even when it disagrees with the rest. */
function checkReading(collection: Collection, before: { id: Id } | undefined, after: { id: Id }): void {
  if (collection === 'sheets') refuse("Seul l'architecte peut ajouter une feuille ou dire ce qu'elle montre.")
  if (!before) return
  if (collection === 'dimensions') refuse("Seul l'architecte peut corriger une cote déjà lue sur une feuille.")
  const { printedArea } = before as Room
  if (printedArea && JSON.stringify(printedArea) !== JSON.stringify((after as Room).printedArea)) {
    refuse("Seul l'architecte peut corriger une surface déjà lue sur une feuille.")
  }
}

/** What a figure measures is looked at when it is said. Later, the figure stays even when that is gone. */
function checkTie(project: Project, before: WrittenDimension | undefined, { measures }: WrittenDimension): void {
  if (measures.kind === 'levels' || !measures.between || JSON.stringify(before?.measures) === JSON.stringify(measures)) return
  const problem = tieProblem(project, measures.between)
  if (problem) refuse(problem)
}

/** Claude proposes. Only the architect confirms a figure, is its origin, or says that a confirmed one also holds elsewhere. */
function checkRights(project: Project, known: Inspection | undefined, after: Inspection): void {
  checkClaims(known, after)
  for (const { at, param } of newLinks(known, after)) {
    const global = 'global' in param ? find(project.globals, param.global) : undefined
    if (global?.value.status !== 'confirmed') continue
    refuse(`${capital(fieldName(at))} : ${quoted(global.name)} est une valeur déjà confirmée. Claude ne peut pas la reprendre ici, mais il peut proposer une valeur.`)
  }
}

/** The values that follow a global value, and did not follow it before. */
function newLinks(before: Inspection | undefined, after: Inspection): Inspection['values'] {
  const linkOf = ({ at, param }: Inspection['values'][number]) => ('global' in param ? `${at.join('.')}=${param.global}` : undefined)
  const links = new Set([undefined, ...(before?.values.map(linkOf) ?? [])])
  return after.values.filter((value) => !links.has(linkOf(value)))
}

function checkClaims(before: Inspection | undefined, after: Inspection): void {
  const place = (at: Field, data: unknown) => `${at.join('.')}=${JSON.stringify(data)}`
  const unchanged = new Set(before?.claims.map(({ at, data }) => place(at, data)))
  const origins = new Set(before?.claims.map(({ at, data }) => place(at, data.origin)))
  for (const { at, data } of after.claims) {
    if (unchanged.has(place(at, data))) continue
    const name = capital(fieldName(at))
    if (data.status === 'confirmed') refuse(`${name} : Claude peut proposer une valeur, mais seul l'architecte la confirme.`)
    if (data.origin?.kind === 'architect') refuse(`${name} : Claude ne peut pas donner une valeur au nom de l'architecte.`)
    if (data.origin && data.origin.kind !== 'request' && !data.origin.at && !origins.has(place(at, data.origin))) {
      refuse(`${name} : il faut indiquer l'endroit de la feuille où la valeur se trouve.`)
    }
  }
}

interface Problem {
  /** The entry that does not suit. */
  with: Place
  reason: string
}

const NAMED: Partial<Record<Element['type'], string>> = { wall: 'Le mur', stair: "L'escalier" }

/** Everything that an entry refers to and that is missing, or does not suit it. */
function problemsOf(project: Project, collection: Collection, entry: { id: Id }, inspection = contentsOf(collection, entry)): Problem[] {
  const problems: Problem[] = []
  const add = (place: Place, reason: string) => problems.push({ with: { in: place.in, id: place.id }, reason })
  const name = () => entryName(project, collection, entry.id)

  for (const ref of inspection.refs) {
    const target = find<{ id: Id }>(project[ref.in], ref.id)
    if (!target) add(ref, ref.type ? `${NAMED[ref.type]} ${quoted(ref.id)} n'existe pas.` : isMissing(ref))
    else if (target === entry) add(ref, `${capital(name())} ne peut pas se citer.`)
    else if (ref.type && (target as Element).type !== ref.type) {
      const unfit = ref.type === 'wall' ? 'ne peut pas porter une ouverture : il faut un mur' : "n'est pas un escalier : un garde-corps ne peut pas le suivre"
      add(ref, `${capital(elementName(project, target as Element))} ${unfit}.`)
    } else if (ref.type === 'wall' && (target as Element).storey !== (entry as Element).storey) {
      add(ref, 'Une ouverture est au même étage que son mur.')
    } else if (ref.in === 'dimensions' && contains(project, ref.id, entry.id)) {
      add(ref, `${capital(name())} ne peut pas faire partie d'elle-même : ${entryName(project, 'dimensions', ref.id)} la contient déjà.`)
    }
  }
  return [...problems, ...unfitGlobals(project, inspection.values, name, 'sense')]
}

type UserName = (at: Field) => string
const ofSetting: UserName = ([setting]) => settingName(String(setting))

/** The global values that make no sense where they are, or that nobody could write there. */
function unfitGlobals(project: Project, values: Inspection['values'], userOf: UserName, judge: 'sense' | 'problem'): Problem[] {
  return values.flatMap(({ at, param, rule }) => {
    const global = 'global' in param ? find(project.globals, param.global) : undefined
    if (!global) return []
    const { unit, [judge]: problemOf } = RULES[rule]
    const problem = global.unit !== unit ? 'son unité ne convient pas' : global.value.status === 'unknown' ? undefined : problemOf(global.value.value)
    if (!problem) return []
    return [{ with: { in: 'globals', id: global.id }, reason: `${quoted(global.name)} ne convient pas pour ${userOf(at)} (${fieldName(at)}) : ${problem}.` }]
  })
}

/** Whether a total has another dimension among its parts, or among the parts of its parts. */
function contains(project: Project, total: Id, part: Id): boolean {
  const seen = new Set<Id>()
  const left = [total]
  for (let id = left.pop(); id !== undefined; id = left.pop()) {
    if (id === part) return true
    const measures = find(project.dimensions, id)?.measures
    if (seen.has(id) || measures?.kind !== 'chain') continue
    seen.add(id)
    left.push(...measures.parts)
  }
  return false
}

/**
 * The entries that no longer go together once some of them have changed, given and returned as `keyOf` writes them:
 * those that refer to something that is gone or does not suit them, and what they refer to. Empty when all is right.
 */
export function conflicts(project: Project, changed: ReadonlySet<string>): Set<string> {
  const found = new Set<string>()
  for (const collection of COLLECTIONS) {
    for (const entry of Object.values(project[collection])) {
      const key = keyOf({ in: collection, id: entry.id })
      if (!changed.has(key) && !contentsOf(collection, entry).refs.some((ref) => changed.has(keyOf(ref)))) continue
      for (const problem of problemsOf(project, collection, entry)) found.add(key).add(keyOf(problem.with))
    }
  }
  for (const [name, setting] of Object.entries(project.settings)) {
    for (const ref of refsOfSetting(name, setting)) {
      if (!find<{ id: Id }>(project[ref.in], ref.id)) found.add(`settings/${name}`).add(keyOf(ref))
    }
  }
  return found
}

function moveOpenings(draft: Draft, changed: Element, before: Element | undefined): void {
  if (changed.type !== 'wall' || !before || before.storey === changed.storey) return
  for (const opening of draft.openingsOf(changed.id)) {
    const moved: Element = { ...opening, storey: changed.storey }
    draft.write('elements', opening.id, moved)
  }
}
