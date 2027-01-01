import { useState } from 'react'
import { typeset } from '../number'
import { Dialog } from './dialog'
import { isWaiting } from './waiting'

interface AddDialogProps {
  title: string
  /** Of the name, which comes first. */
  label: string
  /** Gives the reason in French when it is refused, or null. */
  onAdd(name: string): string | null
  onClose(): void
  /** What else can be said of it. */
  children?: React.ReactNode
}

/** Something new: its name, and what is already known of it. */
export function AddDialog({ title, label, onAdd, onClose, children }: AddDialogProps) {
  const [name, setName] = useState('')
  const [refusal, setRefusal] = useState<string | null>(null)
  function add() {
    const reason = onAdd(name.trim())
    setRefusal(reason)
    if (!reason) onClose()
  }
  return (
    <Dialog title={title} onClose={onClose}>
      <form className="stack" autoComplete="off" onSubmit={(event) => { event.preventDefault(); if (!isWaiting(event.currentTarget)) add() }}>
        <label className="field"><span>{label}</span><input type="text" autoFocus value={name} onChange={(event) => { setName(event.target.value); setRefusal(null) }} /></label>
        {children}
        {refusal && <p className="refusal" role="alert">{typeset(refusal)}</p>}
        <div className="dialog-buttons">
          <button type="button" className="button" onClick={onClose}>Annuler</button>
          <button type="submit" className="button is-main" disabled={name.trim() === ''}>Ajouter</button>
        </div>
      </form>
    </Dialog>
  )
}
