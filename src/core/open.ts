import type { Id, Question } from './types'
import type { Write } from './writes'

type Candidate = Question['candidates'][number]

/** One way to answer, with what it does. */
export interface Option extends Omit<Candidate, 'way'> {
  writes: Write[]
  /** Why it cannot be done, in French. */
  problem?: string
}

/** What becomes of the project when a question is answered. */
export type Outcome =
  | { refused: string }
  | {
      writes: Write[]
      /** Questions that this answer closes, even if the values still disagree. */
      settle: Id[]
      /** Written dimensions that were decided together. None of them is asked again for what this answer built. */
      about?: readonly Id[]
    }

/** A question together with what its answers do. */
export interface Open {
  question: Question
  /** The ways to give any value, whether it is a candidate or not. */
  options(value: number): Option[]
  answer(value: number | 'keep', chosen?: Chosen): Outcome
  /** For a value that several figures were found for: what each one writes. Written lengths that say the same are not asked for themselves. */
  alternatives?: ReadonlyArray<readonly Write[]>
}

/** Which one is meant when several candidates have the same value. */
export type Chosen = Pick<Candidate, 'moves' | 'way'>

/** Before the identifier of a question that the architect has put off. It is kept beside the answers, and answers nothing. */
const LATER = 'later:'

export const laterKey = (id: Id): Id => LATER + id

/** Said of an answer that changes nothing in the model. */
export const STAYS = 'rien ne bouge'

/** Puts a question together from the ways to answer it. */
export function asked(
  question: Omit<Question, 'candidates'>,
  candidates: readonly Option[],
  { other, keep, settle = [], about = [] }: { other(value: number): Option[]; keep: Outcome; settle?: Id[]; about?: readonly Id[] },
): Open {
  const same = (options: readonly Option[], value: number) => options.filter((option) => Math.abs(option.value - value) < 1e-6)
  const options = (value: number) => {
    const known = same(candidates, value)
    return known.length > 0 ? known : other(value)
  }
  return {
    question: { ...question, candidates: candidates.map((candidate) => shown(candidate, same(candidates, candidate.value))) },
    options,
    answer(value, { way, moves } = {}) {
      if (value === 'keep') return 'refused' in keep ? keep : { ...keep, about }
      const ways = options(value)
      const isMeant = (option: Option) => String([...(option.moves ?? [])].sort()) === String([...(moves ?? [])].sort())
      const option = way !== undefined ? ways[way] : moves ? ways.find(isMeant) : ways[0]
      if (!option) return { refused: "Cette réponse n'est plus proposée." }
      return option.problem === undefined ? { writes: option.writes, settle, about } : { refused: option.problem }
    },
  }
}

function shown(option: Option, same: readonly Option[]): Candidate {
  const { value, origin, label, moves } = option
  return { value, origin, label, ...(moves && moves.length > 0 && { moves }), ...(same.length > 1 && { way: same.indexOf(option) }) }
}
