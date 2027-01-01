import { Slider } from '../parts/slider'
import { Switch } from '../parts/switch'
import { useStore } from '../store'
import type { Underlay } from './underlay'

/** Shows or hides the sheets under the plan, and how strong they are. Nothing when the storey has none. */
export function UnderlayControl({ underlay }: { underlay: Underlay }) {
  const { isShown, opacity, sheets } = useStore(underlay.state, (state) => state)
  if (sheets.length === 0) return null
  return (
    <div className="sheets-underlay">
      <Switch label={sheets.length > 1 ? 'Feuilles sous le plan' : `${sheets[0]!.name} sous le plan`} isOn={isShown} onChange={(next) => underlay.state.set({ isShown: next })} />
      {isShown && (
        <Slider label="Force de la feuille" value={Math.round(opacity * 100)} min={10} max={100} step={5} text={`${Math.round(opacity * 100)} %`} onChange={(next) => underlay.state.set({ opacity: next / 100 })} />
      )}
    </div>
  )
}
