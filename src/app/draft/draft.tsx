import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { find } from '../../core/values'
import { boxOf } from '../../plan/polygon'
import { Begin } from '../begin'
import { OFFLINE } from '../../online/line'
import { useDesk, useWorkshop } from '../context'
import { signsOn } from '../land/on-plan'
import { Icon } from '../parts/icons'
<<<<<<< ours
import { BenchContext, tableOf, useBench, useBoard, type Bench } from './bench'
=======
import { useSheetsSide } from '../sheets/own'
import { UnderPlan, useBoxUnder } from '../sheets/under-plan'
import { joined } from '../sheets/underlay'
import { BenchContext, tableOf, useBoard, type Bench } from './bench'
>>>>>>> theirs
import { ChoiceBar } from './choices'
import { firstStorey } from './choosing'
import { ZOOM_STEP } from './constants'
import { Dock } from './dock'
import './draft.css'
import { createEasel, type Easel } from './easel'
import { follow, forgetOffline } from './follow'
import { Foot, type Refusal, type Switches } from './foot'
import { listenKeys } from './keys'
import { Pad, type Asked } from './pad'
import { belowOf, boxOfMarks, coveredOf, pictureOf } from './picture'
import { SelectionBar } from './selection'
import { Storeys } from './storeys'
import { Tools } from './tools'
import { boxAround } from './where'

interface DraftProps {
  /** A tool needs a composition, and the project has none: the architect asks to make it. */
  onMissing(): void
  /** Opens the values of what is chosen. */
  onValues(): void
  /** Opens the storeys and their heights. */
  onStoreys(): void
}

/** The plan on which one draws. */
export function Draft({ onMissing, onValues, onStoreys }: DraftProps) {
  const { desk, online, selection } = useWorkshop()
  const { underlay } = useSheetsSide()
  const projectId = useDesk((state) => state.project.id)
  const hasStorey = useDesk(({ project }) => Object.keys(project.storeys).length > 0)
  const table = useMemo(() => tableOf(desk), [desk, projectId])
  const { board } = table
  const root = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const plan = useRef<HTMLCanvasElement>(null)
  const over = useRef<HTMLCanvasElement>(null)
  const [easel, setEasel] = useState<Easel | null>(null)
  const [asked, ask] = useState<Asked | null>(null)
  const [refusal, setRefusal] = useState<Refusal | null>(null)
  const [switches, setSwitches] = useState<Switches>({ hasMagnet: true, showsBelow: true, fingerDraws: false })
  const bench = useMemo((): Bench => ({ board, ask, tell: (text) => setRefusal({ text, selected: board.state().selected }), onMissing }), [board, onMissing])

  // The board hears of a change before anything else is done with it.
  useEffect(() => {
    let known = desk.state.get().project
    board.update(known)
    return desk.state.subscribe(() => {
      const { project } = desk.state.get()
      if (project === known) return
      known = project
      board.update(project)
      const { storey } = board.state()
      if (storey === null || !find(project.storeys, storey)) board.setStorey(firstStorey(project))
      setRefusal(null)
    })
  }, [board, desk])

  useEffect(() => {
    const made = createEasel({ frame: frame.current!, plan: plan.current!, over: over.current! }, board, table.place, (field) => ask({ kind: 'entry', field }), underlay.paint)
    const unfollow = follow(board, desk, selection, (ids) => {
      const box = boxAround(desk.state.get().project, ids)
      if (box) made.reveal(box)
    })
    setEasel(made)
    frame.current!.focus({ preventScroll: true })
    const unlisten = listenKeys({ root: root.current!, board, easel: made, ask })
    return () => {
      unlisten()
      unfollow()
      table.place = made.dispose()
    }
  }, [table])

  useEffect(() => forgetOffline(board, online.connection), [board, online])
  useEffect(() => online.connection.onBack(() => setRefusal((last) => (last?.text === OFFLINE ? null : last))), [online])

  const { hasMagnet, fingerDraws, showsBelow } = switches
  useEffect(() => easel?.aid({ hasMagnet, fingerDraws }), [easel, hasMagnet, fingerDraws])

  const close = useCallback(() => {
    ask(null)
    frame.current?.focus({ preventScroll: true })
  }, [])

  return (
    <BenchContext value={bench}>
      <div
        ref={root} className="draft"
        // After a click, the keys go back to the plan. Those who walk with the keyboard stay where they are.
        onClick={(event) => { if (event.detail > 0 && (event.target as Element).closest('button') && !(event.target as Element).closest('[role="dialog"]')) frame.current?.focus({ preventScroll: true }) }}
      >
        <Tools />
        <ChoiceBar />
        <div className="draft-stage">
          <div ref={frame} className="draft-plan" tabIndex={0} role="application" aria-label="Plan à dessiner" onPointerDownCapture={() => ask(null)}>
            <canvas ref={plan} />
            <canvas ref={over} />
          </div>
          {easel && <Sheet easel={easel} showsBelow={showsBelow} />}
          <Storeys onStoreys={onStoreys} />
          {easel && <UnderPlan easel={easel} />}
          {!hasStorey && <Begin onBegin={onStoreys} />}
          {easel && hasStorey && (
            <>
              <div className="draft-zoom" role="group" aria-label="Zoom">
                <button type="button" className="icon-button" aria-label="Agrandir" title="Agrandir (+)" onClick={() => easel.zoom(ZOOM_STEP)}><Icon name="plus" /></button>
                <button type="button" className="icon-button" aria-label="Réduire" title="Réduire (-)" onClick={() => easel.zoom(1 / ZOOM_STEP)}><Icon name="minus" /></button>
                <button type="button" className="icon-button" aria-label="Tout voir" title="Tout voir (V)" onClick={easel.fit}><Icon name="fit" /></button>
              </div>
              <SelectionBar easel={easel} onValues={onValues} />
              <Dock easel={easel} asked={asked} />
            </>
          )}
        </div>
        {easel && <Foot easel={easel} refusal={refusal} switches={switches} onSwitch={(change) => setSwitches({ ...switches, ...change })} />}
        {easel && asked && <PlacedPad easel={easel} asked={asked} onClose={close} />}
      </div>
    </BenchContext>
  )
}

/** Keeps the drawing of the storey up to date. */
function Sheet({ easel, showsBelow }: { easel: Easel; showsBelow: boolean }) {
  const project = useDesk((state) => state.project)
  const rooms = useDesk((state) => state.rooms)
  const storey = useBoard((state) => state.storey)
  const tool = useBoard((state) => state.tool)
  const picture = useMemo(() => pictureOf(project, storey ?? '', rooms), [project, storey, rooms])
  const below = useMemo(() => (showsBelow ? belowOf(project, storey ?? '') : []), [project, storey, showsBelow])
  const under = useBoxUnder(project, storey)
  const whole = useMemo(() => ({
    ...picture,
    marks: [...picture.marks, ...coveredOf(project, storey ?? '', tool)],
    // A new storey is drawn over the one that carries it.
<<<<<<< ours
    box: picture.box ?? boxOfMarks(below),
  }), [picture, below, project, storey, tool])
  const land = useMemo(() => signsOn(project, storey ?? ''), [project, storey])
  useEffect(() => easel.show(whole, below, land), [easel, whole, below, land])
=======
    box: joined(picture.box ?? boxOfMarks(below), under),
  }), [picture, below, under, project, storey, tool])
  useEffect(() => easel.show(whole, below), [easel, whole, below])
>>>>>>> theirs
  return null
}

function PlacedPad({ easel, asked, onClose }: { easel: Easel; asked: Asked; onClose(): void }) {
  const { board } = useBench()
  // The side is chosen once: figures that jump cannot be typed.
  const [isLeft] = useState(() => {
    const { tip, size } = easel.state.get()
    return tip !== null && tip[0] > size.width / 2
  })
  /** A typed length can end out of sight. */
  const follow = useCallback((field: string) => {
    const length = board.state().overlay.find((one) => one.kind === 'measure' && one.field === field)
    if (length?.kind === 'measure') easel.reveal(boxOf([length.from, length.to]))
  }, [board, easel])
  return <Pad asked={asked} isLeft={isLeft} onGiven={follow} onClose={onClose} />
}
