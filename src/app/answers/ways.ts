import { answersTo, apply } from '../../core'
import { elementNames } from '../../core/french'
import { memo } from '../../core/memo'
import type { Command, Id, Project, Question } from '../../core/types'
import { find, given } from '../../core/values'
import { analyse } from '../../project'
import { kindsText } from '../panels/words'
import { titleOf } from './facts'
import { partsOf, type Said } from './label'

/** One way to give a value, with all that it does to the building, before it is accepted. */
export interface Way {
  said: Said
  command: Command
  /** What its own words say that moves. */
  moves: readonly Id[]
  changes: readonly Id[]
  raises: readonly Question[]
  after: Project
  /** Why it cannot be accepted, in French. */
  problem?: string
}

const asked = memo<Project, Question[]>()
const askedOf = (project: Project) => asked(project, [], () => analyse(project).questions)

const kept = memo<Project, Map<string, Way[]>>()
const waysIn = (project: Project) => kept(project, [], () => new Map())
const keyOf = ({ id }: Question, value: number) => `${id} ${value}`

/** What each way to give a value does. It tries the answer on the whole building, so that it is kept for as long as this one stays. */
export function waysOf(project: Project, question: Question, value: number): Way[] {
  const known = waysIn(project)
  const key = keyOf(question, value)
  const ways = known.get(key) ?? tried(project, question, value)
  known.set(key, ways)
  return ways
}

export const areReady = (project: Project, question: Question, value: number) => waysIn(project).has(keyOf(question, value))

function tried(project: Project, question: Question, value: number): Way[] {
  const answers = answersTo(project, question.id, value, askedOf)
  if (answers.length === 0 && question.setting) return [settled(project, question, value)]
  return answers.map(({ label, command, changes, raises, after, problem }) =>
    ({ said: partsOf(label), command, moves: command.moves ?? [], changes, raises, after, ...(problem !== undefined && { problem }) }))
}

/** What only the reading of the ground asks for is a setting like the others. */
function settled(project: Project, { setting, candidates }: Question, value: number): Way {
  const command: Command = { do: 'settings', field: setting!, to: given(value) }
  const label = candidates.find((candidate) => candidate.value === value)?.label ?? ''
  const way = { said: partsOf(label), command, moves: [], changes: [] }
  const result = apply(project, [command], 'architect')
  if (!result.ok) return { ...way, raises: [], after: project, problem: result.reason }
  const before = new Set(askedOf(project).map(({ id }) => id))
  return { ...way, raises: askedOf(result.project).filter(({ id }) => !before.has(id)), after: result.project }
}

/** More names than this are counted instead. */
const NAMED = 3

/** What an answer changes besides what it says, and what it makes one ask afterwards: one or two sentences, or none. */
export function consequences(project: Project, question: Question, { moves, changes, raises, after }: Way): string[] {
  const said = new Set([...moves, ...question.concerns.flatMap((concern) => (concern.field ? [concern.id] : []))])
  const others = changes.filter((id) => !said.has(id)).flatMap((id) => find(project.elements, id) ?? [])
  const [first, ...more] = raises.map((raised) => titleOf(after, raised))
  return [
    ...(others.length > 0 ? [`${others.length > 1 ? 'Changent aussi' : 'Change aussi'} : ${others.length > NAMED ? kindsText(others) : elementNames(project, others)}.`] : []),
    ...(first ? [`Ensuite, ${more.length > 0 ? `${raises.length} nouvelles questions, dont` : 'une nouvelle question'} : ${lower(first)}.`] : []),
  ]
}

const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1)
