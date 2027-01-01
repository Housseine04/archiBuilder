import { Suspense, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Display, StandardView } from '../../view/types'
import { useDesk, useStage, useWorkshop } from '../context'
import { Icon } from '../parts/icons'
import { later } from '../parts/later'
import { awaited } from '../plans/before'
import { groupsOf } from '../plans/sheets'
import { Visit } from '../visit/visit'
import { GuestFinishes } from './guest-finishes'
import { GuestPlans } from './guest-plans'

const GuestAround = later(() => import('./guest-around').then((made) => made.GuestAround))

type Tab = 'maquette' | 'visit' | 'plans' | 'finishes'

/** Everything that the link lets through. A saved view may hide some of it, and one comes back to this. */
export const WHOLE: Partial<Display> = { storey: null, apart: 0, cut: null, sun: null, furniture: true, people: true, surroundings: true }

interface GuestProjectProps {
  /** What the maquette shows at first, and again with « Tout ». */
  whole: Partial<Display>
  readSurroundings(): Promise<Blob>
  /** At the end of the bar. */
  children?: ReactNode
}

/** A project to look at, without anything to change: the maquette, the visit, the drawings and the finishes. For a client, and for a version. */
export function GuestProject({ whole, readSurroundings, children }: GuestProjectProps) {
  const { stage } = useWorkshop()
  const project = useDesk((state) => state.project)
  const mode = useStage((state) => state.mode)
  const picture = useStage((state) => state.picture)
  const [tab, setTab] = useState<Exclude<Tab, 'visit'>>('maquette')
  const groups = useMemo(() => (awaited(project).length > 0 ? [] : groupsOf(project)), [project])
  const isVisit = mode === 'visit'
  const { around } = project.settings
  const isCovered = tab !== 'maquette'
  const tabs: Array<{ id: Tab; name: string }> = [
    { id: 'maquette', name: 'Maquette' }, { id: 'visit', name: 'Visite' },
    ...(groups.length > 0 ? [{ id: 'plans' as const, name: 'Plans' }] : []), ...(Object.keys(project.finishes).length > 0 ? [{ id: 'finishes' as const, name: 'Finitions' }] : []),
  ]

  useEffect(() => stage.cover(isCovered), [stage, isCovered])

  function goTo(next: Tab) {
    setTab(next === 'visit' ? 'maquette' : next)
    if (next === 'visit') stage.enter(null)
  }

  return (
    <div className="app guest">
      {!isVisit && (
        <header className="guest-bar">
          <h1>{project.name}</h1>
          <nav className="tabs" aria-label="Écrans">
            {tabs.map(({ id, name }) => (
              <button key={id} id={`tab-${id}`} type="button" aria-current={id === tab ? 'page' : undefined} disabled={id === 'visit' && picture !== 'shown'} onClick={() => goTo(id)}>{name}</button>
            ))}
          </nav>
          {children && <div className="guest-ways">{children}</div>}
        </header>
      )}
      <main>
        <div className="guest-picture" inert={isCovered}>
          <GuestPicture>{around && <Suspense><GuestAround around={around} read={readSurroundings} /></Suspense>}</GuestPicture>
          {!isVisit && picture === 'shown' && <LookBar whole={whole} />}
        </div>
        {tab === 'plans' && <GuestPlans groups={groups} />}
        {tab === 'finishes' && <GuestFinishes />}
      </main>
    </div>
  )
}

function GuestPicture({ children }: { children: ReactNode }) {
  const { desk, stage } = useWorkshop()
  const attempt = useStage((state) => state.attempt)
  const picture = useStage((state) => state.picture)
  const mode = useStage((state) => state.mode)
  const isStopped = useDesk((state) => state.isStopped)
  return (
    <div className="picture">
      <canvas key={attempt} ref={stage.mount} aria-label={mode === 'visit' ? 'Visite du bâtiment' : 'Maquette du bâtiment'} />
      {isStopped
        ? <div className="loading" role="alert"><p>Le calcul du bâtiment s'est arrêté.</p><button type="button" className="button" onClick={desk.retry}>Réessayer</button></div>
        : picture === 'waiting' && <p className="loading" role="status">Chargement de la maquette</p>}
      {picture === 'failed' && <div className="loading" role="alert"><p>La 3D ne peut pas s'afficher dans ce navigateur.</p><button type="button" className="button" onClick={stage.retry}>Réessayer</button></div>}
      {children}
      {mode === 'visit' && <Visit />}
    </div>
  )
}

/** Which storey to look at, and from where. Always under the thumb. */
function LookBar({ whole }: Pick<GuestProjectProps, 'whole'>) {
  const { stage } = useWorkshop()
  const { storeys, elevations, elements } = useDesk((state) => state.project)
  const views = useDesk((state) => state.views)
  const storey = useStage((state) => state.display.storey)
  const labels = useStage((state) => state.display.labels)
  const floors = Object.values(storeys).sort((a, b) => a.order - b.order)
  const hasNames = Object.values(elements).some((element) => element.type === 'room' && element.name)
  const look = (does: () => void) => () => {
    document.getElementById('guest-views')?.hidePopover()
    does()
  }
  const goTo = (view: StandardView) => look(() => {
    stage.show(whole)
    stage.goTo(view)
  })
  return (
    <div className="look-bar">
      {floors.length > 1 && (
        <div className="look-storeys" role="group" aria-label="Étage affiché">
          <button type="button" aria-pressed={storey === null} onClick={() => stage.show(whole)}>Tout</button>
          {floors.map(({ id, name }) => <button key={id} type="button" aria-pressed={storey === id} onClick={() => stage.show({ storey: id })}>{name}</button>)}
        </div>
      )}
      <button type="button" className="look-views" popoverTarget="guest-views"><Icon name="views" />Vues</button>
      <div id="guest-views" className="menu look-menu" popover="auto">
        {views.map((view) => <button key={view.id} type="button" onClick={look(() => stage.recall(view))}>{view.name}</button>)}
        {views.length > 0 && <hr />}
        <button type="button" onClick={goTo('corner')}>Angle</button>
        <button type="button" onClick={goTo('street')}>Rue</button>
        <button type="button" onClick={goTo('top')}>Dessus</button>
        {Object.values(elevations).map((one) => <button key={one.id} type="button" onClick={goTo({ elevation: one.towards })}>{one.name}</button>)}
        {hasNames && <><hr /><button type="button" aria-pressed={labels} onClick={look(() => stage.show({ labels: !labels }))}>Noms et surfaces{labels && <Icon name="check" />}</button></>}
      </div>
    </div>
  )
}
