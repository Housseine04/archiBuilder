import type { Id } from '../../core/types'
import { useDesk } from '../context'
import { planLines, storeyToShow } from '../parts/plan-picture'
import { useRefusal } from '../parts/refusal'
import { useRun } from './run'
import { newId } from './value-commands'
import { newSection } from './view-commands'

/** Cuts the building through its middle. The line is then placed on the plan. */
export function AddSection({ onAdded }: { onAdded(id: Id): void }) {
  const project = useDesk((state) => state.project)
  const run = useRun()
  const { tell, refusal } = useRefusal()
  const storey = storeyToShow(project)
  const plan = storey === null ? null : planLines(project, storey)
  if (!plan) return <p className="note is-quiet">Une coupe se place sur un plan : dessinez d'abord des murs.</p>
  function add(isAcross: boolean) {
    const id = newId()
    const reason = run('Nouvelle coupe', [newSection(project, id, plan!, isAcross)])
    tell(reason)
    if (!reason) onAdded(id)
  }
  return (
    <>
      <div className="button-pair">
        <button type="button" className="button" onClick={() => add(false)}>Ajouter une coupe de gauche à droite</button>
        <button type="button" className="button" onClick={() => add(true)}>Ajouter une coupe de bas en haut</button>
      </div>
      {refusal}
    </>
  )
}
