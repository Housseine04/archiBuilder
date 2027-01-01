import type { Field } from '../../core/types'
import type { Finding, FoundValue } from '../../reading'
import { typeset } from '../number'
import { NumberField } from '../parts/number-field'
import { isUncertain } from './marks'

interface FindingCardProps {
  finding: Finding
  isOpen: boolean
  onOpen(): void
  onAccept(): void
  onReject(): void
  /** The architect's own figure: the rest is accepted with it. */
  onCorrect(field: Field, value: number): string | null
}

/** One thing that Claude read: in one line, and once touched with its figures and what to do with it. */
export function FindingCard({ finding, isOpen, onOpen, onAccept, onReject, onCorrect }: FindingCardProps) {
  const { text, size, values, certainty } = finding
  return (
    <li className={isOpen ? 'claude-finding is-open' : 'claude-finding'} data-chosen={isOpen || undefined}>
      <button type="button" className="claude-finding-name" aria-expanded={isOpen} onClick={onOpen}>
        <span>{typeset(text)}</span>
        <span className="figure">{size}</span>
      </button>
      {isOpen && (
        <div className="claude-finding-body">
          {values.map((value) => (
            <NumberField key={value.field.join()} label={value.label} value={value.value} unit={value.unit} note={typeset(sourceOf(value))} onChange={(next) => onCorrect(value.field, next)} />
          ))}
          {isUncertain(finding) && <p className="note">{typeset(`Claude n'en est sûr qu'à ${Math.round(certainty * 100)} %.`)}</p>}
          <div className="button-pair">
            <button type="button" className="button" onClick={onReject}>Refuser</button>
            <button type="button" className="button is-main" onClick={onAccept}>Accepter</button>
          </div>
        </div>
      )}
    </li>
  )
}

const sourceOf = ({ text, isAsked }: FoundValue) => (isAsked ? 'proposé par Claude' : text === null ? "d'après le dessin" : `écrit « ${text} »`)
