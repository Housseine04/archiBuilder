import { clean } from '../../core/values'
import { typeset, written, type Range } from '../number'

/** Asks whether a figure was typed in centimetres. Nothing is given before the answer. */
export function Doubt({ value, range, onAnswer }: { value: number; range: Range; onAnswer(value: number): void }) {
  const isPossible = Math.abs(value) <= range.end
  const answers = [clean(value / 100), ...(isPossible ? [value] : [])]
  return (
    <div className="doubt" role="alert">
      <p>{typeset(isPossible ? 'Est-ce bien en mètres ?' : `${written(value, 'm')} m, c'est trop. Vouliez-vous dire :`)}</p>
      {answers.map((one) => <button key={one} type="button" className="button" onClick={() => onAnswer(one)}>{typeset(`${written(one, 'm')} m`)}</button>)}
    </div>
  )
}
