import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { Id, Point, Project, Question, Storey } from '../../core/types'
import { decimal } from '../../core/french'
import { find, known } from '../../core/values'
import { createLandBoard } from '../../edit/land'
import { landSigns } from '../../edit/land/signs'
import { sceneOf } from '../../edit/scene'
import { boxOf, type Box } from '../../plan/polygon'
import { ZOOM_STEP } from '../draft/constants'
import '../draft/draft.css'
import { Sign } from '../draft/icons'
import { pictureOf } from '../draft/picture'
import { barOf } from '../draft/view'
import { typeset } from '../number'
import { Icon } from '../parts/icons'
import { useStore } from '../store'
import { Choices } from './choices'
import { AROUND } from './constants'
import { Dock, LandPad, type AskedFigure } from './figures'
import { listenKeys } from './keys'
import { LandPanel } from './panel'
import { profileOf, type Way } from './profile'
import type { Run } from './run'
import { createLandSheet, type LandSheet } from './sheet'
import { Tools } from './tools'
import './land.css'

interface LandPlanProps {
  project: Project
  questions: readonly Question[]
  run: Run
  /** What was chosen in the panel, to show it first. */
  selected?: Id | null
  onClose(): void
}

/** The names of the rooms would cover the land. */
const NO_ROOMS: Parameters<typeof pictureOf>[2] = new Map()

/** The storey that stands nearest to level 0,00: the land is drawn around it. */
function storeyAtZero({ storeys, levels }: Project): Id | null {
  const away = ({ level }: Storey) => Math.abs(known(find(levels, level)?.elevation) ?? Infinity)
  return Object.values(storeys).sort((a, b) => away(a) - away(b))[0]?.id ?? null
}

/** What is in sight at first. Before the land is drawn, there is room for it around the building. */
function extentOf({ settings: { ground } }: Project, building: Box | null): Box | null {
  const corners: Point[] = [...(ground?.outline.points ?? []), ...(building ? [[building.minX, building.minY], [building.maxX, building.maxY]] as const : [])]
  if (corners.length === 0) return null
  const { minX, minY, maxX, maxY } = boxOf(corners)
  const room = ground ? AROUND.land : Math.max(maxX - minX, maxY - minY) * AROUND.building
  return { minX: minX - room, minY: minY - room, maxX: maxX + room, maxY: maxY + room }
}

/** The widest scale bar, in pixels. */
const WIDEST = 132

/** The plan on which the land around the building is drawn, with its values beside it. */
export function LandPlan({ project, questions, run, selected = null, onClose }: LandPlanProps) {
  const runNow = useRef(run)
  runNow.current = run
  const board = useMemo(() => {
    const made = createLandBoard(project, (label, commands) => runNow.current(label, commands))
    made.setStorey(storeyAtZero(project))
    made.setTool(project.settings.ground ? 'select' : 'plot')
    made.select(selected)
    return made
  }, [project.id])
  // The board hears of a change before the next gesture.
  useLayoutEffect(() => board.update(project), [board, project])
  const state = useSyncExternalStore(board.subscribe, board.state)
  const [way, setWay] = useState<Way | null>(null)
  const [asked, setAsked] = useState<AskedFigure | null>(null)
  const [switches, setSwitches] = useState({ hasMagnet: true, fingerDraws: false })
  const [sheet, setSheet] = useState<LandSheet | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const plan = useRef<HTMLCanvasElement>(null)
  const over = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const made = createLandSheet(frame.current!, plan.current!, over.current!, board, (field) => setAsked({ field }))
    setSheet(made)
    frame.current!.focus({ preventScroll: true })
    const unlisten = listenKeys({ root: root.current!, board, sheet: made, ask: (field, typed) => setAsked({ field, typed }) })
    return () => {
      unlisten()
      made.dispose()
    }
  }, [board])
  useEffect(() => sheet?.aid(switches), [sheet, switches])

  const picture = useMemo(() => pictureOf(project, state.storey ?? '', NO_ROOMS), [project, state.storey])
  const cut = useMemo(() => profileOf(project, way, state.selected)?.line ?? null, [project, way, state.selected])
  useEffect(() => {
    const built = sceneOf(project, state.storey ?? '').shell()
    sheet?.show({ building: picture.marks, signs: (mm) => landSigns(project, mm, built), cut, box: extentOf(project, picture.box) })
  }, [sheet, project, picture, cut, state.storey])

  // The height of what was just drawn is asked at once. Going on drawing leaves it for later.
  useEffect(() => {
    const { tool, isDrawing, entries } = board.state()
    const open = entries.find(({ value }) => value === null)
    if (state.selected !== null && tool !== 'select' && !isDrawing && open) setAsked({ field: open.field })
  }, [board, state.selected])

  const close = useCallback(() => {
    setAsked(null)
    frame.current?.focus({ preventScroll: true })
  }, [])

  return (
    <section className="land-screen" aria-label="Plan du terrain" ref={root}>
      <header className="land-head">
        <h2>Terrain</h2>
        <button type="button" className="button" onClick={onClose}>Terminé</button>
      </header>
      <div className="draft">
        <Tools board={board} tool={state.tool} />
        <Choices project={project} board={board} state={state} />
        <div className="draft-stage">
          <div ref={frame} className="draft-plan" tabIndex={0} role="application" aria-label="Plan du terrain à dessiner" onPointerDownCapture={() => setAsked(null)}>
            <canvas ref={plan} />
            <canvas ref={over} />
          </div>
          <div className="draft-zoom" role="group" aria-label="Zoom">
            <button type="button" className="icon-button" aria-label="Agrandir" title="Agrandir (+)" onClick={() => sheet?.zoom(ZOOM_STEP)}><Icon name="plus" /></button>
            <button type="button" className="icon-button" aria-label="Réduire" title="Réduire (-)" onClick={() => sheet?.zoom(1 / ZOOM_STEP)}><Icon name="minus" /></button>
            <button type="button" className="icon-button" aria-label="Tout voir" title="Tout voir (V)" onClick={() => sheet?.fit()}><Icon name="fit" /></button>
          </div>
          {sheet && <PlacedDock sheet={sheet} board={board} state={state} asked={asked} onAsk={(field) => setAsked({ field })} />}
        </div>
        <footer className="draft-foot">
          <p className={state.hint?.isRefusal ? 'is-refused' : ''} role={state.hint?.isRefusal ? 'alert' : 'status'}>{state.hint && typeset(state.hint.text)}</p>
          <div className="draft-switches">
            <button type="button" role="switch" aria-label="Aimant" aria-checked={switches.hasMagnet} onClick={() => setSwitches({ ...switches, hasMagnet: !switches.hasMagnet })}><Sign name="magnet" /><span>Aimant</span></button>
            <button type="button" role="switch" aria-label="Dessiner au doigt" aria-checked={switches.fingerDraws} onClick={() => setSwitches({ ...switches, fingerDraws: !switches.fingerDraws })}><Sign name="finger" /><span>Dessiner au doigt</span></button>
          </div>
          {sheet && <ScaleBar sheet={sheet} />}
        </footer>
        {asked && <LandPad board={board} state={state} asked={asked} onAsk={(field) => setAsked({ field })} onClose={close} />}
      </div>
      <aside className="land-side" aria-label="Valeurs du terrain">
        <LandPanel project={project} questions={questions} run={run} selected={state.selected} onSelect={board.select} way={way} onWay={setWay} />
      </aside>
    </section>
  )
}

function PlacedDock({ sheet, ...rest }: { sheet: LandSheet } & Omit<React.ComponentProps<typeof Dock>, 'isBusy' | 'isHigh'>) {
  const isBusy = useStore(sheet.state, (state) => state.isBusy)
  const isLow = useStore(sheet.state, (state) => state.isLow)
  return <Dock isBusy={isBusy} isHigh={isLow} {...rest} />
}

function ScaleBar({ sheet }: { sheet: LandSheet }) {
  const scale = useStore(sheet.state, (state) => state.scale)
  const length = barOf(scale, WIDEST)
  const text = length >= 1 ? `${length} m` : `${decimal(length)} m`
  return <div className="draft-scale" role="img" aria-label={`Échelle : la barre mesure ${text}`}><span>{text}</span><i style={{ width: length * scale }} /></div>
}
