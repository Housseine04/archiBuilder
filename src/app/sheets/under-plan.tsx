import { useEffect, useMemo, useState } from 'react'
import type { Id, Project } from '../../core/types'
import type { Box } from '../../plan/polygon'
import { useDesk } from '../context'
import { useBoard } from '../draft/bench'
import type { Easel } from '../draft/easel'
import { useNavigation } from '../navigation'
import { Icon } from '../parts/icons'
import { Slider } from '../parts/slider'
import { Switch } from '../parts/switch'
import { useStore } from '../store'
import { useSheetsSide } from './own'
import { boxUnder } from './underlay'
import './under-plan.css'

/** The architect's own sheets under the plan of their storey: which ones, and how strong. Nothing when the storey has none. */
export function UnderPlan({ easel }: { easel: Easel }) {
  const { underlay } = useSheetsSide()
  const project = useDesk((state) => state.project)
  const storey = useBoard((state) => state.storey)
  const { hidden, opacity, sheets } = useStore(underlay.state, (state) => state)
  const { openSheet } = useNavigation()
  const [isOpen, setIsOpen] = useState(false)

  useEffect(() => {
    const unlisten = underlay.onChange(easel.repaint)
    return () => {
      unlisten()
      underlay.clear()
    }
  }, [underlay, easel])
  useEffect(() => underlay.follow(project, storey), [underlay, easel, project, storey])

  if (sheets.length === 0) return null
  const show = (id: string, isShown: boolean) => {
    const next = new Set(hidden)
    if (isShown) next.delete(id)
    else next.add(id)
    underlay.state.set({ hidden: next })
  }
  const isShown = sheets.some(({ id }) => !hidden.has(id))
  const name = sheets.length > 1 ? 'Feuilles' : 'Feuille'
  return (
    <div className={`under-plan${isOpen ? ' is-open' : ''}`}>
      <button type="button" className={`under-plan-name${isShown ? ' is-on' : ''}`} aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
        <Icon name="sheets" /><span>{name}{isOpen && ' sous le plan'}</span>{isOpen && <Icon name="close" />}
      </button>
      {isOpen && (
        <div className="under-plan-body">
          {sheets.map((sheet) => (
            <div key={sheet.id}>
              <Switch label={sheet.name} isOn={!hidden.has(sheet.id)} onChange={(next) => show(sheet.id, next)} />
              <button type="button" className="link" onClick={() => openSheet({ sheet: sheet.id })}>Ouvrir la feuille</button>
            </div>
          ))}
          {isShown && <Slider label="Force" value={Math.round(opacity * 100)} min={10} max={100} step={5} text={`${Math.round(opacity * 100)}\u202f%`} onChange={(next) => underlay.state.set({ opacity: next / 100 })} />}
        </div>
      )}
    </div>
  )
}

/** What the shown sheets of a storey cover, in metres. */
export function useBoxUnder(project: Project, storey: Id | null): Box | null {
  const hidden = useStore(useSheetsSide().underlay.state, (state) => state.hidden)
  return useMemo(() => boxUnder(project, storey, hidden), [project.sheets, storey, hidden])
}
