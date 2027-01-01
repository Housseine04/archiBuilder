import { storeysOf } from '../../core/storeys'
import { useDesk } from '../context'
import { Icon } from '../parts/icons'
import { useBench, useBoard } from './bench'
import { goToStorey } from './follow'

/** The storeys as they stand, the highest first. */
export function Storeys({ onStoreys }: { onStoreys(): void }) {
  const { board } = useBench()
  const project = useDesk((state) => state.project)
  const storey = useBoard((state) => state.storey)
  const storeys = storeysOf(project).reverse()
  const goTo = (next: string) => goToStorey(board, project, next)
  return storeys.length > 0 && (
    <nav className="draft-storeys" aria-label="Étages">
      <ul>
        {storeys.map(({ id, name }) => <li key={id}><button type="button" aria-pressed={id === storey} title={name} onClick={() => goTo(id)}>{name}</button></li>)}
      </ul>
      <select aria-label="Étage" value={storey ?? ''} onChange={(event) => goTo(event.target.value)}>
        {storeys.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select>
      <button type="button" className="icon-button" aria-label="Gérer les étages" title="Gérer les étages" onClick={onStoreys}><Icon name="storeys" /></button>
    </nav>
  )
}
