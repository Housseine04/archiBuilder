import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { Id } from '../core/types'
import { Begin } from './begin'
import { useDesk, useStage, useWorkshop } from './context'
import { ImageDialog } from './export/image-dialog'
import type { FirstStep } from './first-step'
import { loadFurnish } from './furnishing'
import { CutSign } from './panels/cut-sign'
import { isUseful, Rail, SidePanel, type PanelId } from './panels/side'
import { Plans } from './plans/plans'
import { TopBar, type Screen, type Tab } from './top-bar'
import { Visit } from './visit/visit'

const loadDraft = () => import('./draft/draft')
const Draft = lazy(() => loadDraft().then((made) => ({ default: made.Draft })))

/** From this width on, the plan and the maquette have room beside each other. */
const WIDE = matchMedia('(min-width: 1180px)')
const useIsWide = () => useSyncExternalStore((listener) => {
  WIDE.addEventListener('change', listener)
  return () => WIDE.removeEventListener('change', listener)
}, () => WIDE.matches)

interface Opened {
  id: PanelId
  /** Opens the compositions at once, for who needs one to draw with. */
  isForAssembly?: boolean
}

export function App() {
  const { desk, selection, stage } = useWorkshop()
  const [screen, setScreen] = useState<Screen>(() => (Object.keys(desk.state.get().project.elements).length === 0 ? 'draft' : 'maquette'))
  const [opened, setOpened] = useState<Opened | null>(null)
  const [wantsBoth, setWantsBoth] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const isWide = useIsWide()
  const isVisit = useStage((state) => state.mode === 'visit')
  const isDraft = screen === 'draft' && !isVisit
  const isBoth = isDraft && wantsBoth && isWide
  const hasPicture = isVisit || screen === 'maquette' || isBoth
  const panel = !isVisit && opened && isUseful(opened.id, hasPicture) ? opened : null
  /** Opened by a touch in the picture, the panel closes with a touch beside the building. */
  const isTouched = useRef(false)

  // Beside the plan, a touch in the picture only chooses, as on the plan.
  useEffect(() => stage.onTouch(isDraft ? null : (id) => {
    if (id !== null) {
      setOpened((before) => {
        if (before?.id !== 'values') isTouched.current = true
        return { id: 'values' }
      })
    } else if (isTouched.current) setOpened((before) => (before?.id === 'values' ? null : before))
  }), [stage, isDraft])

  useEffect(() => stage.cover(!hasPicture), [stage, hasPicture])
  // They are there at once, also when the connection is lost in the meantime.
  useEffect(() => void Promise.all([loadDraft(), loadFurnish()]).catch(() => undefined), [])

  function open(next: Opened | null) {
    isTouched.current = false
    setOpened(next)
  }

  function close() {
    // The keyboard goes back to where the panel was opened.
    document.querySelector<HTMLElement>('.rail [aria-expanded="true"]')?.focus()
    open(null)
  }

  function goTo(next: Tab) {
    if (next === 'visit') stage.enter(null)
    else setScreen(next)
  }

  function begin(step: FirstStep) {
    if (step.on === 'draft') setScreen('draft')
    else open({ id: step.on })
  }

  /** Draws on the storey of a plan, or where one was. */
  function draw(storey: Id | null) {
    if (storey !== null) selection.goTo(storey)
    setScreen('draft')
  }

  const show = (ids: readonly Id[]) => {
    selection.seek(ids)
    if (hasPicture) stage.find(ids)
  }

  return (
    <div className="app">
      {!isVisit && <TopBar tab={screen} onTab={goTo} />}
      <main>
        {/* Behind the plan and the drawings, the picture keeps its place. */}
        <div
          className={`bench${isDraft ? ' is-draft' : ''}${isBoth ? ' is-both' : ''}${screen === 'plans' ? ' is-behind' : ''}`} inert={screen === 'plans' && !isVisit}
          onKeyDown={(event) => { if (event.key === 'Escape' && panel && !(event.target as Element).closest('.draft')) close() }}
        >
          <Picture isCovered={!hasPicture} onBegin={begin} />
          {isDraft && (
            <Suspense fallback={<div className="draft" />}>
              <Draft onMissing={() => open({ id: 'values', isForAssembly: true })} onValues={() => open({ id: 'values' })} onStoreys={() => open({ id: 'storeys' })} />
            </Suspense>
          )}
          {!isVisit && <Rail open={panel?.id ?? null} hasPicture={hasPicture} both={isDraft && isWide ? { isOn: isBoth, onSwitch: () => setWantsBoth(!isBoth) } : null} onOpen={(id) => open(id && { id })} />}
          {panel && <SidePanel {...panel} isForAssembly={panel.isForAssembly ?? false} hasPicture={hasPicture} hasPlan={isDraft} onClose={close} onExport={() => setIsExporting(true)} onShow={show} />}
        </div>
        {screen === 'plans' && !isVisit && <Plans onDraw={draw} onStoreys={() => { setScreen('draft'); open({ id: 'storeys' }) }} />}
        {isExporting && <ImageDialog onClose={() => setIsExporting(false)} />}
      </main>
      <Stopped />
    </div>
  )
}

function Picture({ isCovered, onBegin }: { isCovered: boolean; onBegin(step: FirstStep): void }) {
  const { stage } = useWorkshop()
  const attempt = useStage((state) => state.attempt)
  const picture = useStage((state) => state.picture)
  const mode = useStage((state) => state.mode)
  const isEmpty = useStage((state) => state.extent === null)
  const isStopped = useDesk((state) => state.isStopped)
  return (
    <div className="picture" inert={isCovered}>
      <canvas key={attempt} ref={stage.mount} aria-label={mode === 'visit' ? 'Visite du bâtiment' : 'Maquette du bâtiment'} />
      {picture === 'waiting' && <p className="loading" role="status">{isStopped ? '' : 'Chargement de la maquette'}</p>}
      {picture === 'failed' && (
        <div className="loading" role="alert">
          <p>La 3D ne peut pas s'afficher dans ce navigateur.</p>
          <button type="button" className="button" onClick={stage.retry}>Réessayer</button>
        </div>
      )}
      {picture === 'shown' && isEmpty && <Begin onBegin={onBegin} />}
      {!isCovered && <CutSign />}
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
