import type { Command } from '../../core/types'
import type { Difference } from '../../reading'
import { typeset } from '../number'
import { useRefusal } from '../parts/refusal'

interface DifferencesProps {
  differences: readonly Difference[]
  run(label: string, commands: Command[]): string | null
  chosen: string | null
  onLook(difference: Difference): void
  /** The project is right. */
  onKeep(difference: Difference): void
}

/** What a newer sheet says differently from the project: the architect follows it or keeps the project, one by one. */
export function Differences({ differences, chosen, run, onLook, onKeep }: DifferencesProps) {
  const { tell, refusal } = useRefusal()
  return (
    <div className="claude-group">
      <h3>Différences avec le projet <span className="figure">{differences.length}</span></h3>
      {refusal}
      <ul className="claude-differences">
        {differences.map((one) => (
          <li key={one.id} className={one.id === chosen ? 'is-open' : undefined} data-chosen={one.id === chosen || undefined}>
            <button type="button" onClick={() => onLook(one)}>{typeset(one.text)}</button>
            <div className="button-pair">
              <button type="button" className="button" onClick={() => onKeep(one)}>Garder le projet</button>
              <button type="button" className="button" onClick={() => tell(run(`Suivre la feuille : ${one.text}`, one.commands))}>Suivre la feuille</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
