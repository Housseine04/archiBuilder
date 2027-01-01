import { lazy, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { Id } from '../core/types'
import { Begin } from './begin'
import { useDesk, useStage, useWorkshop } from './context'
import { ImageDialog } from './export/image-dialog'
import type { FirstStep } from './first-step'
import { loadFurnish } from './furnishing'
<<<<<<< ours
import { KeepingLine } from './keeping'
import { CutSign } from './panels/cut-sign'
import { LandSign } from './panels/land-sign'
=======
import { NavigationContext, type Navigation } from './navigation'
>>>>>>> theirs
import { isUseful, Rail, SidePanel, type PanelId } from './panels/side'
import type { SheetPlace } from './part'
import { PARTS } from './part-list'
import { fetchAhead } from './parts/later'
import { Plans } from './plans/plans'
import { TopBar, type Screen, type Tab } from './top-bar'
import { Visit } from './visit/visit'

const loadDraft = () => import('./draft/draft')
const Draft = lazy(() => loadDraft().then((made) => ({ default: made.Draft })))
const loadLandPlan = () => import('./land/plan')
const LandPlan = lazy(() => loadLandPlan().then((made) => ({ default: made.LandPlan })))

const SCREENS = PARTS.flatMap(({ screen }) => screen ?? [])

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
  /** The part of the land that its panel shows first. */
  landPart?: Id | null
}

export function App() {
  const { shelf, desk, selection, stage } = useWorkshop()
  const [screen, setScreen] = useState<Screen>(() => (Object.keys(desk.state.get().project.elements).length === 0 ? 'draft' : 'maquette'))
  const [opened, setOpened] = useState<Opened | null>(null)
  const [wantsBoth, setWantsBoth] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
<<<<<<< ours
  /** The plan of the land stands in front of everything else, and alone hears the keys. */
  const [drawsLand, setDrawsLand] = useState(false)
  const isWide = useIsWide()
  const isVisit = useStage((state) => state.mode === 'visit')
  const isDraft = screen === 'draft' && !isVisit && !drawsLand
=======
  /** What the sheets are opened for. Each time anew, even for the same place. */
  const [focus, setFocus] = useState<{ place: SheetPlace | null; count: number }>({ place: null, count: 0 })
  const isWide = useIsWide()
  const isVisit = useStage((state) => state.mode === 'visit')
  const isDraft = screen === 'draft' && !isVisit
  /** A screen that covers the plan and the maquette, with their panels. */
  const isApart = screen !== 'draft' && screen !== 'maquette' && !isVisit
  const apart = isApart && SCREENS.find(({ id }) => id === screen)
>>>>>>> theirs
  const isBoth = isDraft && wantsBoth && isWide
  const hasPicture = isVisit || (!drawsLand && (screen === 'maquette' || isBoth))
  const panel = !isVisit && !drawsLand && opened && isUseful(opened.id, hasPicture) ? opened : null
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
<<<<<<< ours
  useEffect(() => void Promise.all([loadDraft(), loadLandPlan(), loadFurnish()]).catch(() => undefined), [])
=======
  useEffect(() => void Promise.all([loadDraft(), loadFurnish()]).catch(() => undefined).then(fetchAhead), [])
>>>>>>> theirs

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
<<<<<<< ours
    setDrawsLand(false)
    if (next === 'visit') stage.enter(null)
    else setScreen(next)
=======
    if (next === 'visit') return stage.enter(null)
    setFocus(({ count }) => ({ place: null, count }))
    setScreen(next)
>>>>>>> theirs
  }

  function drawLand(landPart: Id | null) {
    open({ id: 'land', landPart })
    setDrawsLand(true)
  }

  function begin(step: FirstStep) {
    if (step.on === 'draft') setScreen('draft')
    else open({ id: step.on })
  }

  const navigation = useMemo((): Navigation => ({
    goTo,
    openPanel(id) {
      setScreen((before) => (before === 'draft' && isUseful(id, false) ? before : 'maquette'))
      open({ id })
    },
    openSheet(place) {
      setFocus(({ count }) => ({ place, count: count + 1 }))
      setScreen('sheets')
    },
  }), [stage])

  /** Draws on the storey of a plan, or where one was. */
  function draw(storey: Id | null) {
    if (storey !== null) selection.goTo(storey)
    setScreen('draft')
  }

  const show = (ids: readonly Id[]) => {
    selection.seek(ids)
    if (hasPicture) stage.find(ids)
  }

<<<<<<< ours
  /** Its values stay open beside the plan, where its corners are pulled. */
  const complete = (id: Id) => {
    setScreen('draft')
    selection.seek([id])
    open({ id: 'values' })
  }

  return (
=======
  const shown = (
>>>>>>> theirs
    <div className="app">
      {!isVisit && <TopBar tab={screen} onTab={goTo} />}
      <KeepingLine shelf={shelf} />
      <main>
        {/* Behind the plan and the drawings, the picture keeps its place. */}
        <div
<<<<<<< ours
          className={`bench${isDraft ? ' is-draft' : ''}${isBoth ? ' is-both' : ''}${screen === 'plans' ? ' is-behind' : ''}`} inert={screen === 'plans' && !isVisit}
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || !panel || (event.target as Element).closest('.draft')) return
            // The plan keeps its selection: this key was for the panel.
            event.preventDefault()
            close()
          }}
=======
          className={`bench${isDraft ? ' is-draft' : ''}${isBoth ? ' is-both' : ''}`} inert={isApart}
          onKeyDown={(event) => { if (event.key === 'Escape' && panel && !(event.target as Element).closest('.draft')) close() }}
>>>>>>> theirs
        >
          <Picture isCovered={!hasPicture} onBegin={begin} onLand={panel?.id === 'land' ? null : () => open({ id: 'land' })} />
          {isDraft && (
            <Suspense fallback={<div className="draft" />}>
              <Draft onMissing={() => open({ id: 'values', isForAssembly: true })} onValues={() => open({ id: 'values' })} onStoreys={() => open({ id: 'storeys' })} />
            </Suspense>
          )}
          {!isVisit && !drawsLand && <Rail open={panel?.id ?? null} hasPicture={hasPicture} both={isDraft && isWide ? { isOn: isBoth, onSwitch: () => setWantsBoth(!isBoth) } : null} onOpen={(id) => open(id && { id })} />}
          {panel && <SidePanel {...panel} isForAssembly={panel.isForAssembly ?? false} landPart={panel.landPart ?? null} hasPicture={hasPicture} hasPlan={isDraft} onClose={close} onExport={() => setIsExporting(true)} onShow={show} onDraw={complete} onDrawLand={drawLand} />}
        </div>
        {apart && (
          <div className="apart">
            <Suspense fallback={<p className="loading is-late" role="status">Chargement</p>}><apart.View key={focus.count} focus={focus.place} /></Suspense>
          </div>
        )}
        {screen === 'plans' && !isVisit && <Plans onDraw={draw} onStoreys={() => { setScreen('draft'); open({ id: 'storeys' }) }} />}
        {drawsLand && <Suspense><Land selected={opened?.landPart ?? null} onClose={() => setDrawsLand(false)} /></Suspense>}
        {isExporting && <ImageDialog onClose={() => setIsExporting(false)} />}
      </main>
      <Stopped />
    </div>
  )
  return <NavigationContext value={navigation}>{shown}</NavigationContext>
}

function Land(ways: { selected: Id | null; onClose(): void }) {
  const { desk } = useWorkshop()
  const project = useDesk((state) => state.project)
  const questions = useDesk((state) => state.questions)
  return <LandPlan project={project} questions={questions} run={desk.run} {...ways} />
}

function Picture({ isCovered, onBegin, onLand }: { isCovered: boolean; onBegin(step: FirstStep): void; onLand: (() => void) | null }) {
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
<<<<<<< ours
      {!isCovered && <CutSign />}
      {!isCovered && onLand && <LandSign onOpen={onLand} />}
=======
      {PARTS.map(({ Over }, i) => Over && <Suspense key={i}><Over /></Suspense>)}
>>>>>>> theirs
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
