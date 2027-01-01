import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Element, Id, Project } from '../../core/types'
import { find } from '../../core/values'
import { Answers } from '../answers/answers'
import { toShow } from '../answers/elements'
import { useDesk, useSelection, useWorkshop } from '../context'
import { PARTS } from '../part-list'
import { Icon, type IconName } from '../parts/icons'
import { assembliesPage } from './assemblies'
import type { Some } from './common'
import { CutPanel } from './cut'
import { DisplayPanel } from './display'
import { ElementPanel, headingOf } from './element'
import { LandFields } from './land'
import { PanelContext, type Page, type PanelActions } from './pages'
import './panels.css'
<<<<<<< ours
=======
import { projectChoices } from './project-choices'
import { QuestionsPanel } from './questions'
>>>>>>> theirs
import { SectionFields } from './section'
import { StoreysPanel } from './storeys'
import { SunPanel } from './sun'
import { TablesPanel } from './tables'
import { ValuesPanel } from './values'
import { ViewsPanel } from './views'

<<<<<<< ours
export type PanelId = 'views' | 'storeys' | 'land' | 'cut' | 'sun' | 'display' | 'values' | 'tables' | 'questions'

const PANELS: Array<{ id: PanelId & IconName; name: string }> = [
  { id: 'views', name: 'Vues' }, { id: 'storeys', name: 'Étages' }, { id: 'land', name: 'Terrain' }, { id: 'cut', name: 'Coupe' }, { id: 'sun', name: 'Soleil' },
=======
type OwnPanel = 'views' | 'storeys' | 'cut' | 'sun' | 'display' | 'values' | 'tables' | 'questions'
export type PanelId = OwnPanel | 'around' | 'people' | 'claude' | 'history'

const OWN: ReadonlyArray<{ id: OwnPanel & IconName; name: string }> = [
  { id: 'views', name: 'Vues' }, { id: 'storeys', name: 'Étages' }, { id: 'cut', name: 'Coupe' }, { id: 'sun', name: 'Soleil' },
>>>>>>> theirs
  { id: 'display', name: 'Affichage' }, { id: 'values', name: 'Valeurs' }, { id: 'tables', name: 'Tableaux' }, { id: 'questions', name: 'Questions' },
]
const OF_PARTS = PARTS.flatMap(({ panels = [] }) => panels)
const PANELS: ReadonlyArray<{ id: PanelId; name: string; icon: IconName }> = [
  ...OWN.map((panel) => ({ ...panel, icon: panel.id })), ...OF_PARTS.filter(({ isInRail }) => isInRail),
]

/** Panels that only change what the maquette shows. */
const PICTURE_ONLY: readonly PanelId[] = ['views', 'cut', 'sun', 'display', ...OF_PARTS.filter(({ isPictureOnly }) => isPictureOnly).map(({ id }) => id)]
export const isUseful = (id: PanelId, hasPicture: boolean) => hasPicture || !PICTURE_ONLY.includes(id)

interface RailProps {
  open: PanelId | null
  hasPicture: boolean
  /** Shows the maquette beside the plan, where there is room for both. */
  both: { isOn: boolean; onSwitch(): void } | null
  onOpen(id: PanelId | null): void
}

/** The names of the panels, always in reach of the thumb. */
export function Rail({ open, hasPicture, both, onOpen }: RailProps) {
<<<<<<< ours
  // What the architect put off does not call any more. It stays in the list.
  const questions = useDesk((state) => state.questions.filter(({ isLater }) => !isLater).length)
=======
  const questions = useDesk((state) => state.questions.length + projectChoices(state.project).length)
>>>>>>> theirs
  const warnings = useDesk((state) => state.warnings.length)
  const count = questions + warnings
  const rail = useRef<HTMLElement>(null)
  // On a phone the row is longer than the screen, and a panel can be opened from elsewhere.
  useEffect(() => { rail.current?.querySelector('[aria-expanded="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }, [open])
  const about = ['Questions', ...(questions > 0 ? [`${questions} à répondre`] : []), ...(warnings > 0 ? [`${warnings} à vérifier`] : [])].join(', ')
  return (
    <nav ref={rail} className="rail" aria-label="Panneaux">
      {both && <button type="button" className="rail-both" aria-pressed={both.isOn} aria-label="Maquette à côté du plan" onClick={both.onSwitch}><Icon name="both" /><span>Maquette</span></button>}
      {PANELS.filter(({ id }) => isUseful(id, hasPicture)).map(({ id, name, icon }) => (
        <button key={id} type="button" aria-expanded={id === open} aria-label={id === 'questions' ? about : name} onClick={() => onOpen(id === open ? null : id)}>
          <span className="rail-icon"><Icon name={icon} />{id === 'questions' && count > 0 && <span className="count">{count}</span>}</span>
          <span>{name}</span>
        </button>
      ))}
    </nav>
  )
}

interface SidePanelProps {
  id: PanelId
  /** Opens the compositions at once, for who needs one to draw with. */
  isForAssembly: boolean
  /** The part of the land that its panel shows first. */
  landPart: Id | null
  hasPicture: boolean
  hasPlan: boolean
  onClose(): void
  onExport(): void
  /** Chooses elements and brings them in front of the eyes, on the screen that is in use. */
  onShow(ids: readonly Id[]): void
  /** Opens one element on the plan, where its contour is drawn. */
  onDraw(id: Id): void
  /** Opens the plan on which the land is drawn, with one of its parts chosen. */
  onDrawLand(part: Id | null): void
}

export function SidePanel({ id, isForAssembly, landPart, hasPicture, hasPlan, onClose, onExport, onShow, onDraw, onDrawLand }: SidePanelProps) {
  const { selection } = useWorkshop()
  const ids = useSelection((state) => state.ids)
  const { elements, sections, id: projectId } = useDesk((state) => state.project)
  const chosen = ids.flatMap((one) => find(elements, one) ?? [])
  const section = ids.length === 1 ? find(sections, ids[0]!) : undefined
  const part = OF_PARTS.find((panel) => panel.id === id)
  const hasChosen = id === 'values' && !isForAssembly && (chosen.length > 0 || section !== undefined)

  function select(next: readonly Id[]) {
    if (next.length > 0) onShow(next)
    else selection.select([])
  }

  return (
    <Panel
      // Another element or project starts again from the top, with its own fields.
      key={hasChosen ? ids.join() : `${id} ${projectId} ${isForAssembly}`}
      name={!hasChosen ? (part ?? PANELS.find((panel) => panel.id === id)!).name : section ? section.name : headingOf(chosen as unknown as Some<Element>)}
      first={isForAssembly ? assembliesPage : null} hasPicture={hasPicture} hasPlan={hasPlan}
      onBack={hasChosen ? () => select([]) : null} onClose={onClose} select={select}
    >
      {id === 'views' && <ViewsPanel onExport={onExport} />}
      {id === 'storeys' && <StoreysPanel />}
      {id === 'land' && <LandFields part={landPart} onDraw={onDrawLand} />}
      {id === 'cut' && <CutPanel />}
      {id === 'sun' && <SunPanel />}
      {id === 'display' && <DisplayPanel />}
      {id === 'values' && (!hasChosen ? <ValuesPanel /> : section ? <SectionFields id={section.id} /> : <ElementPanel elements={chosen as unknown as Some<Element>} />)}
      {id === 'tables' && <TablesPanel />}
<<<<<<< ours
      {id === 'questions' && <Asked onShow={select} onDraw={onDraw} />}
=======
      {id === 'questions' && <QuestionsPanel />}
      {part && <Suspense><part.View /></Suspense>}
>>>>>>> theirs
    </Panel>
  )
}

/** The questions and what to check. Each one that opens shows its place behind the panel. */
function Asked({ onShow, onDraw }: Pick<SidePanelProps, 'onShow' | 'onDraw'>) {
  const { desk } = useWorkshop()
  const [project, questions, warnings, rooms] = [useDesk((state) => state.project), useDesk((state) => state.questions), useDesk((state) => state.warnings), useDesk((state) => state.rooms)]
  return (
    <Answers
      project={project} questions={questions} warnings={warnings} rooms={rooms} run={desk.run} onUndo={desk.undo} onShow={onShow}
      onDraw={(question) => { const [first] = toShow(project, question); if (first !== undefined) onDraw(first) }}
    />
  )
}

interface PanelProps {
  name: string
  /** A page that is open from the start. */
  first: Page | null
  hasPicture: boolean
  hasPlan: boolean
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
function Panel({ name, first, hasPicture, hasPlan, onBack, onClose, select, children }: PanelProps) {
  const project = useDesk((state) => state.project)
  const [pages, setPages] = useState<Opened[]>(first ? [{ ...first, number: 0, from: null }] : [])
  const count = useRef(0)
  const header = useRef<HTMLElement>(null)
  const chosen = useRef(select)
  chosen.current = select

  const actions = useMemo((): PanelActions => ({
    open: (page) => setPages((before) => [...before, { ...page, number: ++count.current, from: document.activeElement as HTMLElement | null }]),
    back: () => setPages((before) => before.slice(0, -1)),
    select: (ids) => chosen.current(ids),
    hasPicture, hasPlan,
  }), [hasPicture, hasPlan])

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
