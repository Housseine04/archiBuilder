import type { Line } from '../../online/line'
import type { Operation } from '../../online/types'
import { Dialog } from '../parts/dialog'
import { useRefusal } from '../parts/refusal'
import { typeset } from '../number'
import { useStore } from '../store'

const NAMES: Record<Exclude<Operation['do'], 'run' | 'save'>, string> = {
  undo: 'Annulation', redo: 'Rétablissement', cancel: "Annulation d'une étape", restore: "Retour à une version", views: 'Vues enregistrées',
}
const nameOf = (operation: Operation) => (operation.do === 'run' ? operation.label : operation.do === 'save' ? `Version « ${operation.name} »` : NAMES[operation.do])

/** The changes that the server refused, each with its reason. None disappears before the architect decides. */
export function Refused({ line, isLost, onClose }: { line: Line; isLost: boolean; onClose(): void }) {
  // What can be made again depends on the whole project.
  const { refused } = useStore(line.state, (state) => state)
  const { tell, refusal } = useRefusal()
  return (
    <Dialog title="Changements non acceptés" onClose={onClose}>
      <ul className="refused-changes">
        {refused.map(({ id, change, reason }) => (
          <li key={id}>
            <b>{typeset(nameOf(change.operation))}</b>
            <p>{typeset(reason ?? '')}</p>
            <div className="button-pair">
              {line.canAgain(id) && <button type="button" className="button" disabled={isLost} onClick={() => tell(line.again(id))}>Refaire</button>}
              <button type="button" className="button" onClick={() => { tell(null); line.drop(id) }}>Abandonner</button>
            </div>
          </li>
        ))}
      </ul>
      {refusal}
      <div className="dialog-buttons"><button type="button" className="button is-main" onClick={onClose}>Fermer</button></div>
    </Dialog>
  )
}
