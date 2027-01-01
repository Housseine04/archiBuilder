import type { Surroundings } from '../../core/types'
import { useStage } from '../context'
import { useStore } from '../store'
import type { AroundBench } from './bench'
import './around.css'

/** The credits that the licences ask for, wherever the surroundings are seen: over the 3D view, on a plan, on a shared link. */
export function Credits({ around }: { around: Pick<Surroundings, 'credits'> }) {
  return (
    <p className="around-credit">
      {around.credits.map(({ text, link }, i) => <span key={text}>{i > 0 && ', '}<a href={link} target="_blank" rel="noreferrer">{text}</a></span>)}
    </p>
  )
}

/** Over the 3D view, as long as the surroundings are in it. */
export function ViewCredits({ bench, around }: { bench: Pick<AroundBench, 'state'>; around: Surroundings }) {
  const hasModel = useStore(bench.state, ({ model }) => model !== null)
  const isShown = useStage(({ display }) => display.surroundings)
  return hasModel && isShown && <Credits around={around} />
}
