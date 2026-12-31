import { find } from '../../core/values'
import { useDesk, useStage, useWorkshop } from '../context'
import { Icon, type IconName } from '../parts/icons'
import { CutPanel } from './cut'
import { DisplayPanel } from './display'
import { ElementPanel, titleOf } from './element'
import { QuestionsPanel } from './questions'
import { StoreysPanel } from './storeys'
import { SunPanel } from './sun'
import { ValuesPanel } from './values'
import { ViewsPanel } from './views'

export type PanelId = 'views' | 'storeys' | 'cut' | 'sun' | 'display' | 'values' | 'questions'

const PANELS: Array<{ id: PanelId & IconName; name: string }> = [
  { id: 'views', name: 'Vues' }, { id: 'storeys', name: 'Étages' }, { id: 'cut', name: 'Coupe' }, { id: 'sun', name: 'Soleil' },
  { id: 'display', name: 'Affichage' }, { id: 'values', name: 'Valeurs' }, { id: 'questions', name: 'Questions' },
]

/** The names of the panels, always in reach of the thumb. */
export function Rail({ open, onOpen }: { open: PanelId | null; onOpen(id: PanelId | null): void }) {
  const questions = useDesk((state) => state.questions.length)
  const warnings = useDesk((state) => state.warnings.length)
  const count = questions + warnings
  const about = ['Questions', ...(questions > 0 ? [`${questions} à répondre`] : []), ...(warnings > 0 ? [`${warnings} à vérifier`] : [])].join(', ')
  return (
    <nav className="rail" aria-label="Réglages de la maquette">
      {PANELS.map(({ id, name }) => (
        <button key={id} type="button" aria-expanded={id === open} aria-label={id === 'questions' ? about : name} onClick={() => onOpen(id === open ? null : id)}>
          <span className="rail-icon"><Icon name={id} />{id === 'questions' && count > 0 && <span className="count">{count}</span>}</span>
          <span>{name}</span>
        </button>
      ))}
    </nav>
  )
}

export function SidePanel({ id, onClose, onExport }: { id: PanelId; onClose(): void; onExport(): void }) {
  const { stage } = useWorkshop()
  const selected = useStage((state) => state.display.selected)
  const element = useDesk((state) => (selected === null ? undefined : find(state.project.elements, selected)))
  const example = useDesk((state) => state.example)
  const isElement = id === 'values' && element !== undefined
  const name = isElement ? titleOf(element) : PANELS.find((panel) => panel.id === id)!.name
  return (
    <aside className="panel" aria-label={name}>
      <header>
        {isElement && <button type="button" className="icon-button" aria-label="Toutes les valeurs" onClick={() => stage.show({ selected: null })}><Icon name="back" /></button>}
        <h2>{name}</h2>
        <button type="button" className="icon-button" aria-label="Fermer le panneau" onClick={onClose}><Icon name="close" /></button>
      </header>
      {/* Another element or project starts again from the top, with its own fields. */}
      <div className="panel-body" key={isElement ? element.id : `${id} ${example}`}>
        {id === 'views' && <ViewsPanel onExport={onExport} />}
        {id === 'storeys' && <StoreysPanel />}
        {id === 'cut' && <CutPanel />}
        {id === 'sun' && <SunPanel />}
        {id === 'display' && <DisplayPanel />}
        {id === 'values' && (isElement ? <ElementPanel element={element} /> : <ValuesPanel />)}
        {id === 'questions' && <QuestionsPanel />}
      </div>
    </aside>
  )
}
