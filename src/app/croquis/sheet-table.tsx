import { memo, useEffect, useImperativeHandle, useMemo, useRef } from 'react'
import type { Id } from '../../core/types'
import type { CroquisSheet, SheetNote } from '../../croquis'
import { createPad } from '../../croquis/pad'
import { toSheet } from '../../croquis/spots'
import { tracesSvg } from '../../croquis/svg'
import type { Hand } from '../../croquis/types'
import type { Spot } from '../../draw/types'
import { Icon } from '../parts/icons'
import { useStore } from '../store'
import type { Bench } from './bench'
import { createTable, type Table } from './table'
import type { Loaded } from './use-croquis'
import type { Stroke } from './writing'

const ZOOM = 1.6
/** One press of an arrow, in pixels. */
const SLIDE = 80

/** One croquis, large, under the hands. */
export function SheetTable({ loaded: { sheet, url }, hand, bench }: { loaded: Loaded; hand: Hand; bench: Bench }) {
  const [frame, image, canvas, over] = [useRef<HTMLDivElement>(null), useRef<HTMLImageElement>(null), useRef<HTMLCanvasElement>(null), useRef<SVGGElement>(null)]
  const table = useRef<Table>(null)
  useImperativeHandle(table, () => createTable({ frame: frame.current!, image: image.current!, canvas: canvas.current!, over: over.current! }, bench), [bench])
  useEffect(() => { const { current } = table; return () => current?.dispose() }, [bench])
  useEffect(() => table.current?.open({ id: sheet.id, url, width: sheet.width, height: sheet.height, at: sheet.at, scale: sheet.scale }), [sheet, url])

  function key(event: React.KeyboardEvent) {
    const does: Record<string, () => void> = {
      '+': () => table.current?.zoom(ZOOM), '=': () => table.current?.zoom(ZOOM), '-': () => table.current?.zoom(1 / ZOOM), '0': () => table.current?.fit(),
      ArrowLeft: () => table.current?.slide(SLIDE, 0), ArrowRight: () => table.current?.slide(-SLIDE, 0), ArrowUp: () => table.current?.slide(0, SLIDE), ArrowDown: () => table.current?.slide(0, -SLIDE),
    }
    const act = does[event.key]
    if (!act || event.metaKey || event.ctrlKey) return
    event.preventDefault()
    act()
  }

  return (
    <div className="sheet-view">
      <div ref={frame} className="sheet-frame croquis-frame" tabIndex={0} role="group" aria-label={`${sheet.title}, zoom et déplacement`} onKeyDown={key}>
        <img ref={image} alt={sheet.title} />
        <canvas ref={canvas} aria-hidden="true" />
        <svg aria-hidden="true"><g ref={over}><Notes sheet={sheet} hand={hand} bench={bench} /></g></svg>
      </div>
      <div className="zoom" role="group" aria-label="Zoom">
        <button type="button" className="icon-button" aria-label="Agrandir" onClick={() => table.current?.zoom(ZOOM)}><Icon name="plus" /></button>
        <button type="button" className="icon-button" aria-label="Réduire" onClick={() => table.current?.zoom(1 / ZOOM)}><Icon name="minus" /></button>
        <button type="button" className="icon-button" aria-label="Voir la feuille entière" onClick={() => table.current?.fit()}><Icon name="fit" /></button>
      </div>
    </div>
  )
}

/** What is written, and what the hand does with it, in millimetres of the sheet. */
function Notes({ sheet, hand, bench }: { sheet: CroquisSheet; hand: Hand; bench: Bench }) {
  const { chosen, carried, aimed, strokes, doing } = useStore(bench.state, (state) => state)
  const target = aimed?.spot ?? (doing.step === 'write' ? doing.from : null)
  const [x, y] = target ? toSheet(sheet, target) : [0, 0]
  return (
    <>
      {sheet.notes.map((note) => <Note key={note.id} note={note} sheet={sheet} isChosen={note.id === chosen} by={carried?.id === note.id ? carried.by : null} />)}
      {strokes.map((stroke, i) => <Line key={i} stroke={stroke} hand={hand} sheet={sheet} />)}
      {target && <g className="croquis-target"><circle cx={x} cy={y} r={3.2} /><circle cx={x} cy={y} r={0.9} /></g>}
    </>
  )
}

interface NoteProps {
  note: SheetNote
  sheet: CroquisSheet
  isChosen: boolean
  /** How far the hand has carried it, in millimetres of the croquis, y up. */
  by: Spot | null
}

/** White space between a note and the line around it, in millimetres. */
const EDGE = 1.6

const Note = memo(function Note({ note: { box: { minX, minY, maxX, maxY }, from, isAnchored, leader, written }, sheet, isChosen, by }: NoteProps) {
  const [left, top] = toSheet(sheet, [minX + (by?.[0] ?? 0) - EDGE, maxY + (by?.[1] ?? 0) + EDGE])
  const [width, height] = [(maxX - minX + 2 * EDGE) * sheet.scale, (maxY - minY + 2 * EDGE) * sheet.scale]
  const [fx, fy] = toSheet(sheet, from)
  return (
    <g>
      {by
        ? isAnchored && <path className="croquis-lead" d={`M${Math.min(left + width, Math.max(left, fx))} ${Math.min(top + height, Math.max(top, fy))}L${fx} ${fy}`} />
        : <g dangerouslySetInnerHTML={{ __html: leader }} />}
      <g {...(by && { transform: `translate(${by[0] * sheet.scale} ${-by[1] * sheet.scale})` })} dangerouslySetInnerHTML={{ __html: written }} />
      {isChosen && <rect className="croquis-chosen" x={left} y={top} width={width} height={height} />}
    </g>
  )
})

/** A line of the Pencil as the hand of the croquis draws it. */
const Line = memo(function Line({ stroke, hand, sheet }: { stroke: Stroke; hand: Hand; sheet: CroquisSheet }) {
  const svg = useMemo(() => {
    const pad = createPad(hand)
    pad.written(stroke)
    return tracesSvg(pad.traces, (spot) => toSheet(sheet, spot), sheet.scale)
  }, [stroke, hand, sheet])
  return <g dangerouslySetInnerHTML={{ __html: svg }} />
})

export const isOn = (sheet: CroquisSheet, id: Id | null): SheetNote | undefined => sheet.notes.find((note) => note.id === id)
