import { useEffect, useRef, useState } from 'react'
import { useDesk, useStage, useWorkshop } from './context'
import { ImageDialog } from './export/image-dialog'
import { Rail, SidePanel, type PanelId } from './panels/side'
import { Plans } from './plans/plans'
import { TopBar, type Tab } from './top-bar'
import { Visit } from './visit/visit'

export function App() {
  const { stage } = useWorkshop()
  const [tab, setTab] = useState<Exclude<Tab, 'visit'>>('maquette')
  const [panel, setPanel] = useState<PanelId | null>(null)
  const [isExporting, setIsExporting] = useState(false)
  /** Opened by a touch in the picture, the panel closes with a touch beside the building. */
  const isTouched = useRef(false)
  const isVisit = useStage((state) => state.mode === 'visit')

  useEffect(() => stage.onTouch((id) => {
    if (id !== null) {
      setPanel((open) => {
        if (open !== 'values') isTouched.current = true
        return 'values'
      })
    } else if (isTouched.current) setPanel((open) => (open === 'values' ? null : open))
  }), [stage])

  useEffect(() => stage.cover(tab === 'plans'), [stage, tab])

  function open(next: PanelId | null) {
    isTouched.current = false
    setPanel(next)
  }

  function close() {
    // The keyboard goes back to where the panel was opened.
    document.querySelector<HTMLElement>('.rail [aria-expanded="true"]')?.focus()
    open(null)
  }

  function goTo(next: Tab) {
    setTab(next === 'plans' ? 'plans' : 'maquette')
    if (next === 'visit') stage.enter(null)
  }

  return (
    <div className="app">
      {!isVisit && <TopBar tab={tab} onTab={goTo} />}
      <main>
        {/* Behind the drawings, the picture keeps its size and its place. */}
        <div className="bench" inert={tab === 'plans'} onKeyDown={(event) => { if (event.key === 'Escape' && panel && !isVisit) close() }}>
          <Picture />
          {!isVisit && <Rail open={panel} onOpen={open} />}
          {!isVisit && panel && <SidePanel id={panel} onClose={close} onExport={() => setIsExporting(true)} />}
        </div>
        {tab === 'plans' && <Plans />}
        {isExporting && <ImageDialog onClose={() => setIsExporting(false)} />}
      </main>
      <Stopped />
    </div>
  )
}

function Picture() {
  const { stage } = useWorkshop()
  const attempt = useStage((state) => state.attempt)
  const picture = useStage((state) => state.picture)
  const mode = useStage((state) => state.mode)
  const isStopped = useDesk((state) => state.isStopped)
  return (
    <div className="picture">
      <canvas key={attempt} ref={stage.mount} aria-label={mode === 'visit' ? 'Visite du bâtiment' : 'Maquette du bâtiment'} />
      {picture === 'waiting' && <p className="loading" role="status">{isStopped ? '' : 'Chargement de la maquette'}</p>}
      {picture === 'failed' && (
        <div className="loading" role="alert">
          <p>La 3D ne peut pas s'afficher dans ce navigateur.</p>
          <button type="button" className="button" onClick={stage.retry}>Réessayer</button>
        </div>
      )}
      {mode === 'visit' && <Visit />}
    </div>
  )
}

function Stopped() {
  const { desk } = useWorkshop()
  const isStopped = useDesk((state) => state.isStopped)
  return isStopped && (
    <div className="stopped" role="alert">
      <p>Le calcul du bâtiment s'est arrêté.</p>
      <button type="button" className="button" onClick={desk.retry}>Réessayer</button>
    </div>
  )
}
