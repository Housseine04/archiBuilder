import { RULES } from '../../core/needed'
import type { Id, Project, Question } from '../../core/types'
import { groupBy } from '../../core/values'
import { placer, type Place, type Rooms } from './places'

export type Part = 'blocking' | 'open' | 'later'

export interface Group {
  place: Place
  questions: Question[]
}

export interface Arranged {
  parts: Record<Part, Group[]>
  /** Every question in the order in which they are asked. */
  order: Question[]
  placeOf: ReadonlyMap<Id, Place>
}

/** These change the areas, and nothing that is drawn. */
const ONLY_AREAS = new Set<unknown>(['headroom', 'roomStep', ...Object.keys(RULES)])

/** Whether something cannot be drawn or shown in 3D before the answer. Where figures disagree, one of them is shown meanwhile. */
const isBlocking = ({ kind, setting }: Question) => kind === 'missing' && !ONLY_AREAS.has(setting?.[0])

export const partOf = (question: Question): Part => (question.isLater ? 'later' : isBlocking(question) ? 'blocking' : 'open')

/** What blocks a drawing comes first and what was put off last. Within each part, one goes through the building place by place. */
export function arrange(project: Project, rooms: Rooms, questions: readonly Question[]): Arranged {
  const place = placer(project, rooms)
  const placeOf = new Map(questions.map((question) => [question.id, place(question)]))
  const groups = (part: Part): Group[] => [...groupBy(questions.filter((question) => partOf(question) === part), ({ id }) => placeOf.get(id)!.key).values()]
    .map((own) => ({ place: placeOf.get(own[0]!.id)!, questions: own }))
    .sort(({ place: { rank: [a, b] } }, { place: { rank: [c, d] } }) => (a === c ? b - d : a < c ? -1 : 1))
  const parts = { blocking: groups('blocking'), open: groups('open'), later: groups('later') }
  return { parts, placeOf, order: Object.values(parts).flat().flatMap((group) => group.questions) }
}

export const countOf = (groups: readonly Group[]) => groups.reduce((sum, { questions }) => sum + questions.length, 0)

/**
 * The question to ask after another one. It takes the place of what was just answered, so that one stays in the same room and meets there
 * the questions that the answer raised. What was put off is only gone through from one of its own. Null when nothing is left to ask.
 */
export function following(before: readonly Question[], left: Id, now: readonly Question[]): Id | null {
  const at = before.findIndex(({ id }) => id === left)
  const wasLater = before[at]?.isLater ?? false
  const others = now.filter(({ id }) => id !== left)
  const gone = before.slice(0, at).findLast(({ id }) => others.some((one) => one.id === id))
  const from = gone ? others.findIndex(({ id }) => id === gone.id) + 1 : 0
  const next = [...others.slice(from), ...(wasLater ? [] : others.slice(0, from))]
  return next.find(({ isLater }) => (isLater ?? false) === wasLater)?.id ?? null
}

/** The neighbour of a question, for a look around that answers nothing. */
export function beside(order: readonly Question[], id: Id, way: 1 | -1): Id | null {
  const at = order.findIndex((question) => question.id === id)
  return at === -1 || order.length < 2 ? null : order[(at + way + order.length) % order.length]!.id
}
