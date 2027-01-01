import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Element, Id, Project } from '../../core/types'
import { find } from '../../core/values'
import { useDesk, useStage, useWorkshop } from '../context'
import { Icon, type IconName } from '../parts/icons'
import type { Some } from './common'
import { CutPanel } from './cut'
import { DisplayPanel } from './display'
import { ElementPanel, titleOf } from './element'
import { PanelContext, type Page, type PanelActions } from './pages'
import './panels.css'
import { QuestionsPanel } from './questions'
import { StoreysPanel } from './storeys'
import { SunPanel } from './sun'
import { TablesPanel } from './tables'
import { ValuesPanel } from './values'
import { ViewsPanel } from './views'

export type PanelId = 'views' | 'storeys' | 'cut' | 'sun' | 'display' | 'values' | 'tables' | 'questions'

const PANELS: Array<{ id: PanelId & IconName; name: string }> = [
  { id: 'views', name: 'Vues' }, { id: 'storeys', name: 'Étages' }, { id: 'cut', name: 'Coupe' }, { id: 'sun', name: 'Soleil' },
  { id: 'display', name: 'Affichage' }, { id: 'values', name: 'Valeurs' }, { id: 'tables', name: 'Tableaux' }, { id: 'questions', name: 'Questions' },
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

interface SidePanelProps {
  id: PanelId
  onClose(): void
  onExport(): void
  /** What is selected on another screen than the maquette, and how to select something else there. */
  selection?: { ids: readonly Id[]; select(ids: readonly Id[]): void }
}

export function SidePanel({ id, onClose, onExport, selection }: SidePanelProps) {
  const { stage } = useWorkshop()
  const touched = useStage((state) => state.display.selected)
  /** The maquette shows one element as selected. The panel can hold others with it. */
  const [group, setGroup] = useState<readonly Id[]>([])
  const own = touched === null ? [] : group[0] === touched ? group : [touched]
  const elements = useDesk((state) => state.project.elements)
  const chosen = (selection?.ids ?? own).flatMap((one) => find(elements, one) ?? [])
  const projectId = useDesk((state) => state.project.id)
  const isElement = id === 'values' && chosen.length > 0

  function select(ids: readonly Id[]) {
    if (selection) return selection.select(ids)
    setGroup(ids)
    if (ids.length === 0) stage.show({ selected: null })
    else stage.find(ids)
    // Too many to be seen together, or without any volume: the panel still shows them.
    if (ids[0] !== undefined) stage.show({ selected: ids[0] })
  }

  return (
    <Panel
      // Another element or project starts again from the top, with its own fields.
      key={isElement ? chosen.map((element) => element.id).join() : `${id} ${projectId}`}
      name={isElement ? titleOf(chosen as unknown as Some<Element>) : PANELS.find((panel) => panel.id === id)!.name}
      onBack={isElement ? () => select([]) : null} onClose={onClose} select={select}
    >
      {id === 'views' && <ViewsPanel onExport={onExport} />}
      {id === 'storeys' && <StoreysPanel />}
      {id === 'cut' && <CutPanel />}
      {id === 'sun' && <SunPanel />}
      {id === 'display' && <DisplayPanel />}
      {id === 'values' && (isElement ? <ElementPanel elements={chosen as unknown as Some<Element>} /> : <ValuesPanel />)}
      {id === 'tables' && <TablesPanel />}
      {id === 'questions' && <QuestionsPanel />}
    </Panel>
  )
}

interface PanelProps {
  name: string
  /** Leaves the selection for the values of the whole building. */
  onBack: (() => void) | null
  onClose(): void
  select: PanelActions['select']
  children: React.ReactNode
}

interface Opened extends Page {
  number: number
  /** What the keyboard goes back to. */
  from: HTMLElement | null
}

/** A panel, and the pages opened in front of it. Each one keeps its place while another is in front. */
function Panel({ name, onBack, onClose, select, children }: PanelProps) {
  const project = useDesk((state) => state.project)
  const [pages, setPages] = useState<Opened[]>([])
  const count = useRef(0)
  const header = useRef<HTMLElement>(null)
  const chosen = useRef(select)
  chosen.current = select

  const actions = useMemo((): PanelActions => ({
    open: (page) => setPages((before) => [...before, { ...page, number: ++count.current, from: document.activeElement as HTMLElement | null }]),
    back: () => setPages((before) => before.slice(0, -1)),
    select: (ids) => chosen.current(ids),
  }), [])

  // What was removed or undone closes its page, with those that were opened from it.
  const lasting = lastingOf(pages, project)
  useEffect(() => { if (lasting.length < pages.length) setPages(lasting) })

  const top = lasting.at(-1)
  const before = useRef(lasting)
  useLayoutEffect(() => {
    const closed = before.current[lasting.length]
    if (lasting.length > before.current.length) header.current?.querySelector('button')?.focus({ preventScroll: true })
    else if (closed?.from?.isConnected) closed.from.focus({ preventScroll: true })
    before.current = lasting
  }, [top?.number])

  const title = top?.title(project) ?? name
  return (
    <PanelContext value={actions}>
      <aside className="panel" aria-label={title}>
        <header ref={header}>
          {top
            ? <button type="button" className="icon-button" aria-label={`Revenir à ${lasting.at(-2)?.title(project) ?? name}`} onClick={actions.back}><Icon name="back" /></button>
            : onBack && <button type="button" className="icon-button" aria-label="Toutes les valeurs" onClick={onBack}><Icon name="back" /></button>}
          <h2>{title}</h2>
          <button type="button" className="icon-button" aria-label="Fermer le panneau" onClick={onClose}><Icon name="close" /></button>
        </header>
        <div className="panel-body" hidden={top !== undefined}>{children}</div>
        {lasting.map(({ number, view }) => <div key={number} className="panel-body" hidden={number !== top?.number}>{view}</div>)}
      </aside>
    </PanelContext>
  )
}

function lastingOf(pages: Opened[], project: Project): Opened[] {
  const gone = pages.findIndex((page) => page.title(project) === null)
  return gone === -1 ? pages : pages.slice(0, gone)
}
