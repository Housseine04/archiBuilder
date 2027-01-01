import { useEffect, useMemo, useState } from 'react'
import { useDesk, useStage, useWorkshop } from '../context'
import { Icon } from '../parts/icons'
import { groupsOf } from '../plans/sheets'
import { awaited } from '../plans/before'
import { Visit } from '../visit/visit'
import { GuestPlans } from './guest-plans'

type Tab = 'maquette' | 'visit' | 'plans'

/** What a client sees: the maquette, the visit and the drawings, without anything to change. */
export function GuestProject() {
  const { stage } = useWorkshop()
  const project = useDesk((state) => state.project)
  const mode = useStage((state) => state.mode)
  const picture = useStage((state) => state.picture)
  const [tab, setTab] = useState<Exclude<Tab, 'visit'>>('maquette')
  const groups = useMemo(() => (awaited(project).length > 0 ? [] : groupsOf(project)), [project])
  const isVisit = mode === 'visit'
  const tabs: Array<{ id: Tab; name: string }> = [{ id: 'maquette', name: 'Maquette' }, { id: 'visit', name: 'Visite' }, ...(groups.length > 0 ? [{ id: 'plans' as const, name: 'Plans' }] : [])]

  useEffect(() => stage.cover(tab === 'plans'), [stage, tab])

  function goTo(next: Tab) {
    setTab(next === 'plans' ? 'plans' : 'maquette')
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
        </header>
      )}
      <main>
        <div className="guest-picture" inert={tab === 'plans'}>
          <GuestPicture />
          {!isVisit && picture === 'shown' && <LookBar />}
        </div>
        {tab === 'plans' && <GuestPlans groups={groups} />}
      </main>
    </div>
  )
}

function GuestPicture() {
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
      {mode === 'visit' && <Visit />}
    </div>
  )
}

/** Which storey to look at, and from where. Always under the thumb. */
function LookBar() {
  const { stage } = useWorkshop()
  const { storeys, elevations } = useDesk((state) => state.project)
  const views = useDesk((state) => state.views)
  const storey = useStage((state) => state.display.storey)
  const floors = Object.values(storeys).sort((a, b) => a.order - b.order)
  const look = (does: () => void) => () => {
    document.getElementById('guest-views')?.hidePopover()
    does()
  }
  return (
    <div className="look-bar">
      {floors.length > 1 && (
        <div className="look-storeys" role="group" aria-label="Étage affiché">
          <button type="button" aria-pressed={storey === null} onClick={() => stage.show({ storey: null })}>Tout</button>
          {floors.map(({ id, name }) => <button key={id} type="button" aria-pressed={storey === id} onClick={() => stage.show({ storey: id })}>{name}</button>)}
        </div>
      )}
      <button type="button" className="look-views" popoverTarget="guest-views"><Icon name="views" />Vues</button>
      <div id="guest-views" className="menu look-menu" popover="auto">
        {views.map((view) => <button key={view.id} type="button" onClick={look(() => stage.recall(view))}>{view.name}</button>)}
        {views.length > 0 && <hr />}
        <button type="button" onClick={look(() => stage.goTo('corner'))}>Angle</button>
        <button type="button" onClick={look(() => stage.goTo('street'))}>Rue</button>
        <button type="button" onClick={look(() => stage.goTo('top'))}>Dessus</button>
        {Object.values(elevations).map((one) => <button key={one.id} type="button" onClick={look(() => stage.goTo({ elevation: one.towards }))}>{one.name}</button>)}
      </div>
    </div>
  )
}
