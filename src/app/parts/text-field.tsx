import { useEffect, useState } from 'react'
import { typeset } from '../number'

interface TextFieldProps {
  label: string
  value: string
  /** Gives the reason in French when the text is refused, or null. */
  onChange(text: string): string | null
  placeholder?: string | undefined
}

/** A name that is kept when the field is left, or with Enter. */
export function TextField({ label, value, onChange, placeholder }: TextFieldProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const [refusal, setRefusal] = useState<string | null>(null)
  useEffect(() => {
    setDraft(null)
    setRefusal(null)
  }, [value])

  function commit() {
    if (draft === null || refusal !== null) return
    const reason = draft.trim() === value ? null : onChange(draft.trim())
    setRefusal(reason)
    if (!reason) setDraft(null)
  }

  return (
    <div className={`text-field${refusal ? ' is-refused' : ''}`}>
      <label className="field">
        <span>{label}</span>
        <input
          type="text" autoComplete="off" enterKeyHint="done" value={draft ?? value} placeholder={placeholder} aria-invalid={refusal !== null}
          onChange={(event) => { setDraft(event.target.value); setRefusal(null) }} onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') commit()
            else if (event.key === 'Escape' && draft !== null) { event.stopPropagation(); setDraft(null); setRefusal(null) }
          }}
        />
      </label>
      {refusal && <p className="refusal" role="alert">{typeset(refusal)}</p>}
    </div>
  )
}
