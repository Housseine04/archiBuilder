import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Id } from '../../core/types'
import { find } from '../../core/values'
import { useDesk, useWorkshop } from '../context'
import { Icon } from '../parts/icons'

import { BenchContext, boardOf, useBoard, type Bench, type Missing } from './bench'
import { ChoiceBar } from './choices'
import { firstStorey } from './choosing'
import { ZOOM_STEP } from './constants'
import { Dock } from './dock'
import './draft.css'
import { createEasel, type Easel } from './easel'
import { Need } from './fields'
import { Foot, type Refusal, type Switches } from './foot'
import { listenKeys } from './keys'
import { Pad, type Asked } from './pad'
import { belowOf, boxOfMarks, coveredOf, pictureOf } from './picture'
import { SelectionBar } from './selection'
import { Storeys } from './storeys'
import { Tools } from './tools'

interface DraftProps {
  /** Something that a tool needs does not exist yet: the architect asks to make it. */
  onMissing(what: Missing): void
  onValues(id: Id): void
  /** Opens the storeys and their heights. */
  onStoreys(): void
}

/** The plan on which one draws. */
export function Draft({ onMissing, onValues, onStoreys }: DraftProps) {
  const { desk } = useWorkshop()
  const projectId = useDesk((state) => state.project.id)
  const board = useMemo(() => boardOf(desk), [desk, projectId])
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
    const made = createEasel({ frame: frame.current!, plan: plan.current!, over: over.current! }, board, (field) => ask({ kind: 'entry', field }))
    setEasel(made)
    frame.current!.focus({ preventScroll: true })
    const unlisten = listenKeys({ root: root.current!, board, easel: made, ask })
    return () => {
      unlisten()
      made.dispose()
    }
  }, [board])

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
          {easel && (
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
  const whole = useMemo(() => ({
    ...picture,
    marks: [...picture.marks, ...coveredOf(project, storey ?? '', tool)],
    // A new storey is drawn over the one that carries it.
    box: picture.box ?? boxOfMarks(below),
  }), [picture, below, project, storey, tool])
  useEffect(() => easel.show(whole, below), [easel, whole, below])
  return storey === null && <div className="draft-empty"><Need what="storeys" /></div>
}

function PlacedPad({ easel, asked, onClose }: { easel: Easel; asked: Asked; onClose(): void }) {
  // The side is chosen once: figures that jump cannot be typed.
  const [isLeft] = useState(() => {
    const { tip, size } = easel.state.get()
    return tip !== null && tip[0] > size.width / 2
  })
  return <Pad asked={asked} isLeft={isLeft} onClose={onClose} />
}
