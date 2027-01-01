import type { Command, CroquisAnchor, CroquisChoices, CroquisFact, CroquisHand, CroquisId, CroquisNote, Id, Point } from '../core/types'
import type { PlacedNote } from './types'

/**
 * What the architect does to the croquis, as new choices. The whole of them is written in one command, so that each gesture
 * is one step to undo.
 */

type Written = Pick<PlacedNote, 'id' | 'kind'>

export const croquisCommand = (choices: CroquisChoices): Command => {
  const kept = filled(choices)
  return { do: 'settings', field: ['croquis'], to: Object.keys(kept).length > 0 ? kept : undefined }
}

export const withHand = (choices: CroquisChoices, hand: CroquisHand): CroquisChoices => filled({ ...choices, hand: { ...choices.hand, ...hand } })

/** Without a direction of sight or a section, the app chooses again. */
export const withView = (choices: CroquisChoices, view: { [K in 'towards' | 'eye' | 'section']?: CroquisChoices[K] | undefined }): CroquisChoices =>
  filled({ ...choices, ...view } as CroquisChoices)

export const withFacts = (choices: CroquisChoices, areShown: boolean): CroquisChoices => filled({ ...choices, hides: areShown ? [] : ['facts'] })

export const withPeople = ({ people: _before, ...choices }: CroquisChoices, areShown: boolean): CroquisChoices => ({ ...choices, ...(areShown && { people: true }) })

/** `isServing` is null when the name of the room decides. */
export function withServing(choices: CroquisChoices, room: Id, isServing: boolean | null): CroquisChoices {
  const { [room]: _before, ...others } = choices.serving ?? {}
  return filled({ ...choices, serving: isServing === null ? others : { ...others, [room]: isServing } })
}

/** Written for the first time. Without `away`, the app finds a place for it. */
export const noted = (choices: CroquisChoices, id: Id, note: CroquisNote): CroquisChoices => ({ ...choices, notes: { ...choices.notes, [id]: note } })

/** Moved on the paper. `away` is counted from what the note is about. Null: the app finds a place again. */
export function moved(choices: CroquisChoices, { id, kind }: Written, away: Point | null): CroquisChoices {
  const place = away && { away: [hundredth(away[0]), hundredth(away[1])] as const }
  if (kind === 'fact') return withFact(choices, id, { away: undefined, ...place })
  return withNote(choices, id, ({ away: _before, ...note }) => ({ ...note, ...place }))
}

/** About something else from now on. The app finds a place for it again. */
export const hungOn = (choices: CroquisChoices, id: Id, croquis: CroquisId, on: CroquisAnchor): CroquisChoices =>
  withNote(choices, id, ({ away: _before, ...note }) => ({ ...note, croquis, on }))

/** An empty text gives a fact its own words back, and takes a note away. `said` is what the app says of this fact now. */
export function rewritten(choices: CroquisChoices, { id, kind }: Written, text: string, said: string): CroquisChoices {
  const now = text.trim()
  if (kind === 'fact') return withFact(choices, id, { text: now && now !== said ? { now, was: said } : undefined })
  return now ? withNote(choices, id, (note) => ({ ...note, text: now })) : removed(choices, id)
}

/** A fact is calculated from the building: it can be left out, and comes back as it is now. */
export const hidden = (choices: CroquisChoices, fact: Id, isHidden: boolean): CroquisChoices => withFact(choices, fact, { isHidden: isHidden || undefined })

/** Takes away a note, or what was written instead of a fact. */
export function removed(choices: CroquisChoices, id: Id): CroquisChoices {
  const [{ [id]: _note, ...notes }, { [id]: _fact, ...facts }] = [choices.notes ?? {}, choices.facts ?? {}]
  return filled({ ...choices, notes, facts })
}

type Loose<T> = { [K in keyof T]?: T[K] | undefined }

function withFact(choices: CroquisChoices, id: Id, change: Loose<CroquisFact>): CroquisChoices {
  const { [id]: before, ...others } = choices.facts ?? {}
  const fact = filled({ ...before, ...change } as CroquisFact)
  return filled({ ...choices, facts: Object.keys(fact).length > 0 ? { ...others, [id]: fact } : others })
}

function withNote(choices: CroquisChoices, id: Id, change: (note: CroquisNote) => CroquisNote): CroquisChoices {
  const note = choices.notes?.[id]
  return note ? { ...choices, notes: { ...choices.notes, [id]: change(note) } } : choices
}

/** Without what says nothing. */
function filled<T extends object>(value: T): T {
  const isEmpty = (one: unknown) => one === undefined || (typeof one === 'object' && one !== null && Object.keys(one).length === 0)
  return Object.fromEntries(Object.entries(value).filter(([, one]) => !isEmpty(one))) as T
}

const hundredth = (value: number) => Math.round(value * 100) / 100
