import { goneProblem, withPart } from './around'
import { isObject, LIMITS } from './check'
import { closedBy, decidedBy } from './contradictions'
import { copyStorey } from './copy'
import { Draft } from './draft'
import { capital, elementName, fieldName, quoted } from './french'
import { keyOf } from './links'
import { moved } from './moved'
import { laterKey } from './open'
import { accepted } from './outputs'
import { entryOf, fieldOf, put, putSettings, refuse, Refused, remove, withField } from './put'
import { openQuestion } from './questions'
import { formerOf, replacedAt } from './replaced'
import { commandProblem } from './shape'
import type { Accepted, Author, Collection, Command, Id, Opening, Point, Project, Refusal, Value } from './types'
import { clean, find, groupBy, resolve } from './values'
import type { Write } from './writes'

/** The settings that Claude can propose, because sheets show them. */
const READ_ON_SHEETS = new Set<unknown>(['north', 'groundLevel'])

/** Settings changed by one group. Each one has all the settings checked again, which takes as long as they are: the app sends a handful, or one for each thing under the building. */
const MOST_SETTINGS = LIMITS.count

/** Applies a group of commands, or none of them. The given project is never modified. */
export function apply(project: Project, commands: Command[], author: Author): Accepted | Refusal {
  if (!Array.isArray(commands)) return { ok: false, index: 0, reason: 'Il faut une liste de commandes.' }
  if (commands.filter((command) => isObject(command) && command.do === 'settings').length > MOST_SETTINGS) {
    return { ok: false, index: 0, reason: `Trop de réglages sont changés à la fois : il en faut ${MOST_SETTINGS} au plus.` }
  }
  const draft = new Draft(project)
  for (const [index, command] of commands.entries()) {
    try {
      const problem = commandProblem(command)
      if (problem) refuse(`Commande non valable. ${capital(problem)}.`)
      applyOne(draft, command, author)
    } catch (error) {
      if (error instanceof Refused) return { ok: false, index, reason: error.message }
      throw error
    }
  }
  widen(draft)
  // What was worked out from the draft on the way is kept with the draft, and not with the project that it became.
  return accepted(project, { ...draft.project })
}

/** An opening that was placed by its middle, or by its far jamb, opens from there once its width is known. */
function widen(draft: Draft): void {
  const { project } = draft
  for (const element of Object.values(project.elements)) {
    if (element.type !== 'opening' || element.anchor === undefined) continue
    const width = resolve(project, element.width)
    if (width === undefined) continue
    const { anchor, ...opening } = element
    const { position } = opening
    const placed: Opening = 'value' in position ? { ...opening, position: { ...position, value: clean(position.value - (anchor === 'middle' ? width / 2 : width)) } } : opening
    draft.write('elements', element.id, placed)
  }
}

function applyOne(draft: Draft, command: Command, author: Author): void {
  const { project } = draft
  switch (command.do) {
    case 'add': {
      const { to, entry } = command
      if (isObject(entry) && Object.hasOwn(project[to], entry.id)) refuse(`L'identifiant ${quoted(entry.id)} est déjà utilisé.`)
      return put(draft, to, entry?.id, entry, author)
    }
    case 'set': {
      const entry = entryOf(project, command.in, command.id)
      return put(draft, command.in, command.id, withField(entry, command.field, command.to), author)
    }
    case 'remove':
      return remove(draft, command.from, command.id, author)
    case 'move':
      return move(draft, new Set(command.ids), command.by, author)
    case 'copy-storey':
      return copyStorey(draft, command.from, command.to, command.ids, author)
    case 'settings': {
      if (author !== 'architect' && !READ_ON_SHEETS.has(command.field[0])) refuse("Seul l'architecte peut changer ce réglage.")
      const gone = goneProblem(project.settings, command.field)
      if (gone) refuse(gone)
      return putSettings(draft, withPart(project.settings, command.field, command.to, (target, field, to) => withField(target, field, to, true)) ?? withField(project.settings, command.field, command.to, true), author)
    }
    case 'rename':
      project.name = command.name
      return
    case 'answer':
      return answer(draft, command, author)
    case 'accept':
      if (author !== 'architect') refuse("Seul l'architecte peut confirmer une valeur.")
      for (const { in: collection, id, field } of command.values) {
        const entry = entryOf(project, collection, id)
        const value = fieldOf(entry, field) as Value | undefined
        if (value?.status !== 'proposed') refuse(`Il n'y a pas de valeur proposée ici (${fieldName(field)}).`)
        // What was seen on a sheet without a figure, such as a shape, is accepted in the same way.
        const confirmed = { status: 'confirmed', ...(value.value !== undefined && { value: value.value }), origin: value.origin }
        put(draft, collection, id, withField(entry, field, confirmed), author)
      }
      return
    case 'review':
      if (author !== 'architect') refuse("Seul l'architecte peut accepter ou refuser un changement.")
      return review(draft, command.in, command.id, command.keep)
  }
}

function review(draft: Draft, collection: Collection, id: Id, isKept: boolean): void {
  const { project } = draft
  const record = replacedAt(project, collection, id)
  if (record === undefined) {
    // The architect may have given each of its values already.
    if (isKept) return
    refuse("Ce changement de Claude a déjà été accepté ou refusé.")
  }
  const former = formerOf(project, collection, id)
  if (!isKept && former) put(draft, collection, id, former, 'architect')
  else if (!isKept) remove(draft, collection, id, 'architect')
  draft.record(keyOf({ in: collection, id }), undefined)
}

function answer(draft: Draft, { question, value, ...chosen }: Extract<Command, { do: 'answer' }>, author: Author): void {
  const { project } = draft
  if (author !== 'architect') refuse("Claude ne peut pas répondre à la place de l'architecte. Il peut proposer une valeur.")
  // On a copy, because its answer is kept and the draft still changes.
  const open = openQuestion({ ...project }, question) ?? refuse("Cette question n'existe plus.")
  if (value === 'later') {
    project.settled = { ...project.settled, [laterKey(question)]: { choice: 'keep' } }
    return
  }
  const outcome = open.answer(value, chosen)
  if ('refused' in outcome) refuse(outcome.refused)
  const decided = decidedBy(project, open, outcome.about)
  for (const writes of groupBy(outcome.writes, (write) => ('in' in write ? `${write.in}/${write.id}` : '')).values()) {
    const [first] = writes as [Write]
    const filled = writes.reduce<unknown>((entry, { field, to }) => withField(entry, field, to), 'in' in first ? entryOf(project, first.in, first.id) : project.settings)
    if ('in' in first) put(draft, first.in, first.id, filled, author)
    else putSettings(draft, filled, author)
  }
  const { [laterKey(question)]: _later, ...settled } = project.settled
  project.settled = { ...settled, ...Object.fromEntries(outcome.settle.map((id) => [id, { choice: value }])) }
  project.settled = { ...project.settled, ...closedBy(project, decided) }
}

function move(draft: Draft, ids: Set<Id>, by: Point, author: Author): void {
  for (const id of ids) {
    const element = find(draft.project.elements, id) ?? refuse(`L'élément ${quoted(id)} n'existe pas.`)
    if (element.type === 'opening' && !ids.has(element.wall)) {
      refuse(`Pour déplacer ${elementName(draft.project, element)}, changez sa position sur le mur.`)
    }
    if (element.type !== 'opening') put(draft, 'elements', id, moved(element, by), author)
  }
}
