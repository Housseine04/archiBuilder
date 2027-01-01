import type { Id } from '../../core/types'
import { useDesk } from '../context'
import { useRefusal } from '../parts/refusal'
import { useRun } from './run'
import { newId } from './value-commands'
import { newElevation } from './view-commands'

/** The building seen from a side that is then chosen. */
export function AddElevation({ onAdded }: { onAdded(id: Id): void }) {
  const project = useDesk((state) => state.project)
  const run = useRun()
  const { tell, refusal } = useRefusal()
  function add() {
    const id = newId()
    const reason = run('Nouvelle façade', [newElevation(project, id)])
    tell(reason)
    if (!reason) onAdded(id)
  }
  return <><button type="button" className="link" onClick={add}>Ajouter une façade</button>{refusal}</>
}
