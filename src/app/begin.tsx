import { useDesk } from './context'
import { firstStep, type FirstStep } from './first-step'

/** In place of a plan or a maquette that has nothing to show yet: what to do first, and the way there. */
export function Begin({ onBegin }: { onBegin(step: FirstStep): void }) {
  const project = useDesk((state) => state.project)
  const step = firstStep(project)
  return (
    <div className="loading">
      <p>{step.text}</p>
      <button type="button" className="button" onClick={() => onBegin(step)}>{step.action}</button>
    </div>
  )
}
