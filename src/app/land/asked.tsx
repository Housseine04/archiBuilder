import type { Id, Question } from '../../core/types'
import { typeset } from '../number'
import type { Run } from './run'

interface AskedProps {
  id: Id
  questions: readonly Question[]
  run: Run
  /** Other words for the question, when its field does not ask for the same figure. */
  text?: string | undefined
}

/** The question of the core about one value of the land, under its field. « Je ne sais pas » puts it after the others. */
export function Asked({ id, questions, run, text }: AskedProps) {
  const question = questions.find((one) => one.id === id)
  if (!question) return null
  if (question.isLater) return <p className="note is-quiet land-later">Inconnu pour le moment. La question reste dans la liste.</p>
  return (
    <div className="incomplete land-asked">
      <p>{typeset(text ?? question.text)}</p>
      <button type="button" className="link" onClick={() => run('Question mise de côté', [{ do: 'answer', question: id, value: 'later' }])}>Je ne sais pas</button>
    </div>
  )
}
