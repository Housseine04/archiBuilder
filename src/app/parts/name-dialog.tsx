import { useState } from 'react'
import { typeset } from '../number'
import { Dialog } from './dialog'

interface NameDialogProps {
  title: string
  label: string
  name: string
  /** What the main button says. */
  action?: string
  /** Gives the reason in French when the name is refused, or null. */
  onName(name: string): string | null
  onClose(): void
}

/** Asks for a name, and closes once it is accepted. */
export function NameDialog({ title, label, name, action = 'Renommer', onName, onClose }: NameDialogProps) {
  const [text, setText] = useState(name)
  const [refusal, setRefusal] = useState<string | null>(null)
  return (
    <Dialog title={title} onClose={onClose}>
      <form
        className="stack" autoComplete="off" onSubmit={(event) => {
          event.preventDefault()
          const reason = onName(text.trim())
          setRefusal(reason)
          if (!reason) onClose()
        }}
      >
        <input className="wide-input" type="text" autoFocus aria-label={label} value={text} onFocus={(event) => event.currentTarget.select()} onChange={(event) => setText(event.target.value)} />
        {refusal && <p className="refusal" role="alert">{typeset(refusal)}</p>}
        <div className="dialog-buttons">
          <button type="button" className="button" onClick={onClose}>Annuler</button>
          <button type="submit" className="button is-main" disabled={text.trim() === ''}>{action}</button>
        </div>
      </form>
    </Dialog>
  )
}
