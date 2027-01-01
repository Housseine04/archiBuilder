import { capital, collectionNoun, quoted, the } from '../../core/french'
import type { Collection, Id } from '../../core/types'
import { Dialog } from '../parts/dialog'
import { useRefusal } from '../parts/refusal'
import { useRun } from './run'

/** Takes something out of the project. While it is used, the core says by what and refuses. */
export function RemoveLink({ from, id, name }: { from: Collection; id: Id; name: string }) {
  const run = useRun()
  const { tell, refusal } = useRefusal()
  const noun = from === 'globals' ? { one: 'valeur partagée', many: 'valeurs partagées', feminine: true } : collectionNoun(from)
  return (
    <>
      {refusal}
      <button type="button" className="link is-removing" onClick={() => tell(run(`${capital(noun.one)} ${quoted(name)} supprimé${noun.feminine ? 'e' : ''}`, [{ do: 'remove', from, id }]))}>Supprimer {the(noun)}</button>
    </>
  )
}

/** Asks before something goes that no step back returns. */
export function RemovalDialog({ title, children, onRemove, onClose }: { title: string; children: React.ReactNode; onRemove(): void; onClose(): void }) {
  return (
    <Dialog title={title} onClose={onClose}>
      <p>{children}</p>
      <div className="dialog-buttons">
        <button type="button" className="button" onClick={onClose}>Garder</button>
        <button type="button" className="button is-main" onClick={() => { onRemove(); onClose() }}>Supprimer</button>
      </div>
    </Dialog>
  )
}
