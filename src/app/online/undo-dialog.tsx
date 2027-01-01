import type { Opened } from '../../online/types'
import { typeset } from '../number'
import { Dialog } from '../parts/dialog'
import { onDay } from './when'

interface UndoDialogProps {
  /** Of the project. */
  name: string
  opened: Pick<Opened, 'steps' | 'canUndo'>
  onUndo(): void
  onClose(): void
}

/** Takes back the last step of a project that is not open, for one that a number without sense keeps from being shown. */
export function UndoDialog({ name, opened: { steps, canUndo }, onUndo, onClose }: UndoDialogProps) {
  const last = canUndo ? steps.findLast(({ undone }) => !undone) : undefined
  return (
    <Dialog title={typeset(`Annuler la dernière étape de « ${name} » ?`)} onClose={onClose}>
      <p>{typeset(last
        ? `« ${last.label} », ${last.author === 'claude' ? 'par Claude, ' : ''}${onDay(last.at)}. Vous pourrez la refaire dans le projet.`
        : "Il n'y a pas d'étape à annuler.")}</p>
      <div className="dialog-buttons">
        <button type="button" className={last ? 'button' : 'button is-main'} onClick={onClose}>Garder</button>
        {last && <button type="button" className="button is-main" onClick={onUndo}>Annuler cette étape</button>}
      </div>
    </Dialog>
  )
}
