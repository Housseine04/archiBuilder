import { Icon } from '../parts/icons'
import { useStore } from '../store'
import { useBench, useBoard } from './bench'
import type { Easel } from './easel'
import { figureText } from './overlay'
import type { Asked } from './pad'
import { isLowPlan } from './where'

/** Height of the lower part of the plan where the dock would cover the work, in pixels. */
const LOW = 130

/** The figures of what is being drawn, and the way to finish without a keyboard. At the bottom, or at the top while one draws at the bottom. */
export function Dock({ easel, asked }: { easel: Easel; asked: Asked | null }) {
  const { board, ask } = useBench()
  const entries = useBoard((state) => state.entries)
  const isDrawing = useBoard((state) => state.isDrawing)
  const isBusy = useStore(easel.state, (state) => state.isBusy)
  const isLow = useStore(easel.state, ({ pressed, size }) => pressed !== null && !isLowPlan(size) && pressed[1] > size.height - LOW)
  if (entries.length === 0 && !isDrawing) return null
  return (
    <div className={`draft-dock${isBusy ? ' is-quiet' : ''}${isLow ? ' is-high' : ''}`} role="group" aria-label="Tracé en cours">
      {entries.map(({ field, label, unit, value }) => (
        <button key={field} type="button" className="draft-slot" aria-expanded={asked?.kind === 'entry' && asked.field === field} onClick={() => ask({ kind: 'entry', field })}>
          <small>{label}</small><span>{value === null ? 'à préciser' : figureText(value, unit)}</span>
        </button>
      ))}
      {isDrawing && (
        <>
          <button type="button" className="draft-dock-act" onClick={board.back}><Icon name="undo" /><span>Point précédent</span></button>
          <button type="button" className="draft-dock-act is-main" onClick={board.finish}><Icon name="check" />Terminer</button>
        </>
      )}
    </div>
  )
}
