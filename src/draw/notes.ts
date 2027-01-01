import { capital, elementNames, entryName, fieldName, list } from '../core/french'
import { removedOf } from '../core/replaced'
import type { Element, Id, Project, Question } from '../core/types'
import { byId, find, groupBy } from '../core/values'
import { analyse } from '../project'
import { FEW } from './block-parts'
import { countProposed, countProposedLand, isProposed, LAND } from './project'
import type { Drawing, Note } from './types'
import type { LeftOut } from './unknown'

/** What a drawing shows, to know which questions concern it. */
export interface Shown {
  elements: ReadonlySet<Id>
  storeys: ReadonlySet<Id>
  /** Null: every level counts, as in a section or a façade. */
  levels: ReadonlySet<Id> | null
}

const REMOVED = 'Supprimé par Claude, à confirmer'

/** Fields that change a section or a façade, and nothing or little of a plan. */
const UPRIGHT = new Set<unknown>([
  'elevation', 'base', 'top', 'from', 'to', 'sill', 'height', 'sillAt', 'headAt', 'transoms', 'ledge', 'cap', 'upper', 'depth', 'risers', 'slopes', 'flatAbove',
])

/** Everything that a drawing has to say so that nobody takes it for a final one: open questions, values to confirm, parts left out. */
export function notesFor(project: Project, shown: Shown, leftOut: readonly LeftOut[] = [], land: readonly string[] = []): Pick<Drawing, 'notes' | 'printed'> {
  const questions = analyse(project).questions.filter((question) => concernsIt(project, shown, question))
  const aboutLand = land.filter((text) => !questions.some((question) => question.text === text))
  const named = (ids: Iterable<Id>) => [...ids].flatMap((id) => find(project.elements, id) ?? []).sort(byId)
  const missing = named(leftOut.filter(({ reason }) => reason === undefined).map(({ id }) => id))
  const reasons = leftOut.flatMap(({ id, reason }) => (reason === undefined ? [] : [{ id, reason }]))
  const elements = named(shown.elements)
  const proposed = elements.filter((element) => isProposed(project, element))
  const proposedLand = shown.levels === null ? countProposedLand(project) : 0
  const waiting = sentence(project, 'Non dessiné, car une valeur manque', missing)
  const removed = removedOf(project).filter(({ storey }) => shown.storeys.has(storey)).sort(byId)
  const notes = [
    ...questions.map(({ text }) => text),
    ...aboutLand,
    ...waiting,
    ...reasons.map(({ reason }) => reason),
    ...sentence(project, 'Valeurs proposées, à confirmer', proposed),
    ...(proposedLand > 0 ? ['Hauteur du terrain proposée, à confirmer.'] : []),
    ...sentence(project, REMOVED, removed),
  ]
  if (notes.length === 0) return { notes }
  return {
    notes,
    printed: [
      ...questionNotes(project, questions, { shown, missing }),
      ...aboutLand.map((text): Note => ({ text, about: 'open', count: 1 })),
      ...(reasons.length > FEW
        ? [{ text: `${reasons.length} parties ne sont pas dessinées : ${elementNames(project, named(reasons.map(({ id }) => id)))}.`, about: 'open' as const, count: reasons.length }]
        : reasons.map(({ reason }): Note => ({ text: reason, about: 'open', count: 1 }))),
      ...waiting.map((text): Note => ({ text, about: 'left-out', count: missing.length })),
      ...proposedNote(project, proposed, countProposed(project, elements, shown.levels ?? Object.keys(project.levels)) + proposedLand),
      ...sentence(project, REMOVED, removed).map((text): Note => ({ text, about: 'proposed', count: removed.length })),
    ],
  }
}

function concernsIt(project: Project, { elements, storeys, levels }: Shown, { concerns, setting }: Question): boolean {
  if (setting && LAND.includes(String(setting[0]))) return levels === null
  // A rule that is the same for the whole building changes none of its lines.
  if (setting?.[0] === 'stairsInRooms') return false
  return concerns.some(({ in: collection, id }) => {
    switch (collection) {
      case 'elements': return elements.has(id)
      case 'storeys': return storeys.has(id)
      case 'levels': return levels === null || levels.has(id)
      case 'dimensions': {
        const dimension = find(project.dimensions, id)
        const shows = find(project.sheets, dimension?.sheet ?? '')?.shows
        // The lengths written on a plan say nothing of a section, and the other way round.
        return levels === null ? dimension?.measures.kind === 'levels' || shows?.kind !== 'plan' : shows?.kind === 'plan' && storeys.has(shows.storey)
      }
      default: return false
    }
  })
}

// ---------------------------------------------------------------- what the sheet prints

/** One line for each question while there are few, or for those of one kind together. What matters most on this drawing comes first. */
function questionNotes(project: Project, questions: readonly Question[], { shown: { levels }, missing }: { shown: Shown; missing: readonly Element[] }): Note[] {
  const isLeftOut = new Set(missing.map(({ id }) => id))
  const isAboutHeights = ({ concerns }: Question) => concerns.some(({ in: collection, id, field }) =>
    collection === 'levels' || UPRIGHT.has(field?.[0]) || find(project.dimensions, id)?.measures.kind === 'levels')
  const weight = (question: Question) =>
    (question.concerns.some(({ id }) => isLeftOut.has(id)) ? 0 : isAboutHeights(question) === (levels === null) ? 10 : 20) + question.importance
  const groups = questions.length > FEW ? [...groupBy(questions, kindOf).values()] : questions.map((question) => [question])
  return groups.map((group) => ({ group, order: Math.min(...group.map(weight)) }))
    .sort((a, b) => a.order - b.order || b.group.length - a.group.length)
    .map(({ group }) => ({ text: group.length === 1 ? group[0]!.text : textFor(project, group), about: 'open', count: group.length }))
}

/** « P2 » comes before « P10 ». */
const IN_ORDER = new Intl.Collator('fr', { numeric: true })

const asked = ({ concerns }: Question) => concerns.filter(({ field }) => field !== undefined)

function kindOf(question: Question): string {
  const [first] = asked(question)
  return question.kind === 'missing' && first ? `${first.in} ${fieldName(first.field!)}` : `${question.kind} ${question.concerns[0]?.in}`
}

function textFor(project: Project, group: readonly Question[]): string {
  const [first] = group
  const places = group.flatMap((question) => (asked(question).length > 0 ? asked(question) : question.concerns))
  const names = (ids: readonly Id[]) => elementNames(project, [...new Set(ids)].flatMap((id) => find(project.elements, id) ?? [])
    .sort((a, b) => IN_ORDER.compare(a.name ?? '', b.name ?? '')))
  const elements = names(places.flatMap(({ in: collection, id }) => (collection === 'elements' ? [id] : [])))
  const others = () => list(places.map(({ in: collection, id }) => entryName(project, collection, id)).sort(IN_ORDER.compare))
  if (first!.kind === 'missing') return `${capital(fieldName(asked(first!)[0]?.field ?? []))} à donner : ${elements || others()}.`
  if (first!.kind === 'contradiction') {
    const sheets = list(group.flatMap(({ concerns }) => concerns.flatMap(({ in: collection, id }) =>
      (collection === 'dimensions' ? [entryName(project, 'sheets', find(project.dimensions, id)?.sheet ?? '')] : []))))
    return `${group.length} désaccords entre des cotes écrites${sheets && ` sur ${sheets}`}.`
  }
  return `${group.length} points à décider, pour ${elements || others()}.`
}

/** The names help while they are few. */
function proposedNote(project: Project, elements: readonly Element[], count: number): Note[] {
  if (count === 0) return []
  const names = elements.length > 0 && elements.length <= FEW ? ` : ${elementNames(project, elements)}` : ''
  return [{ text: `${count > 1 ? `${count} valeurs` : '1 valeur'} à confirmer, en brun sur le dessin${names}.`, about: 'proposed', count }]
}

const sentence = (project: Project, start: string, elements: readonly Element[]): string[] =>
  elements.length > 0 ? [capital(`${start} : ${elementNames(project, elements)}.`)] : []

/** One line for a version to be shown: how much is still to be completed or confirmed. */
export function summaryOf(notes: readonly Note[]): Note[] {
  const countOf = (about: Note['about']) => notes.reduce((total, note) => total + (note.about === about ? note.count : 0), 0)
  const said = (count: number, one: string, many: string) => (count === 0 ? [] : [count === 1 ? `1 ${one}` : `${count} ${many}`])
  const waiting = [...said(countOf('open'), 'point à compléter', 'points à compléter'), ...said(countOf('proposed'), 'valeur à confirmer', 'valeurs à confirmer')]
  const sentences = [
    ...(waiting.length > 0 ? [`${waiting.join(' et ')}.`] : []),
    ...said(countOf('left-out'), "partie n'est pas dessinée.", 'parties ne sont pas dessinées.'),
  ]
  return sentences.length > 0 ? [{ text: `Version de présentation : ${sentences.join(' ')}`, about: 'summary', count: 1 }] : []
}
