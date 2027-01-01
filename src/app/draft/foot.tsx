import { decimal } from '../../core/french'
import type { BoardState } from '../../edit/types'
import { typeset } from '../number'
import { useStore } from '../store'
import { useBoard } from './bench'
import type { Easel } from './easel'
import { Sign, type SignName } from './icons'
import { barOf } from './view'

export interface Switches {
  hasMagnet: boolean
  showsBelow: boolean
  fingerDraws: boolean
}

export interface Refusal {
  text: string
  /** What was selected then. */
  selected: BoardState['selected']
}

/** `short` is what there is room for on a tablet held upright. */
const SWITCHES: ReadonlyArray<{ id: keyof Switches; name: string; short: string; sign: SignName }> = [
  { id: 'hasMagnet', name: 'Aimant', short: 'Aimant', sign: 'magnet' },
  { id: 'showsBelow', name: 'Étage du dessous', short: 'Dessous', sign: 'below' },
  { id: 'fingerDraws', name: 'Dessiner au doigt', short: 'Doigt', sign: 'finger' },
]

/** The widest scale bar, in pixels. */
const WIDEST = 132

/** What to do next, what helps to draw, and the scale. */
export function Foot({ easel, refusal, switches, onSwitch }: { easel: Easel; refusal: Refusal | null; switches: Switches; onSwitch(change: Partial<Switches>): void }) {
  const hint = useBoard((state) => state.hint)
  const selected = useBoard((state) => state.selected)
  // Without a storey, the middle of the screen says it.
  const hasStorey = useBoard((state) => state.storey !== null)
  const isTold = refusal?.selected === selected
  const said = isTold ? refusal.text : hasStorey ? hint?.text : undefined
  const isRefusal = isTold || hint?.isRefusal === true
  return (
    <footer className="draft-foot">
      <p className={isRefusal ? 'is-refused' : ''} role={isRefusal ? 'alert' : 'status'}>{said && typeset(said)}</p>
      <div className="draft-switches">
        {SWITCHES.map(({ id, name, short, sign }) => (
          <button key={id} type="button" role="switch" aria-checked={switches[id]} aria-label={name} onClick={() => onSwitch({ [id]: !switches[id] })}><Sign name={sign} /><span>{name}</span><small>{short}</small></button>
        ))}
      </div>
      <ScaleBar easel={easel} />
    </footer>
  )
}

function ScaleBar({ easel }: { easel: Easel }) {
  const scale = useStore(easel.state, (state) => state.view.scale)
  const length = barOf(scale, WIDEST)
  const text = length >= 1 ? `${length} m` : `${decimal(length)} m`
  return (
    <div className="draft-scale" role="img" aria-label={`Échelle : la barre mesure ${text}`}>
      <span>{text}</span>
      <i style={{ width: length * scale }} />
    </div>
  )
}
