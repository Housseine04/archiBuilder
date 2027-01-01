import { useDesk } from './context'
import { firstStep, type FirstStep } from './first-step'
import { useNavigation } from './navigation'

/** In place of a plan or a maquette that has nothing to show yet: what to do first, and the way there. */
export function Begin({ onBegin }: { onBegin(step: FirstStep): void }) {
  const project = useDesk((state) => state.project)
  const { goTo } = useNavigation()
  const step = firstStep(project)
  return (
    <div className="loading">
      <p>{step.text}</p>
      <button type="button" className="button" onClick={() => onBegin(step)}>{step.action}</button>
      {step.on === 'draft' && <button type="button" className="link" onClick={() => goTo('sheets')}>{Object.keys(project.sheets).length > 0 ? 'Voir les feuilles' : 'Ajouter des feuilles'}</button>}
    </div>
  )
}
