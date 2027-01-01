import { useEffect, useRef, useState } from 'react'
import type { Globe } from '../../around/frame'
import { fromSquare, toSquare, type Tile } from '../../around/read/tiles'
import type { Survey } from '../../around/survey'
import { TAP } from '../../view/constants'
import { listen } from '../draft/hands'
import type { Spot } from '../draft/view'
import { Icon } from '../parts/icons'
import { useRefusal } from '../parts/refusal'
import { drawn, paintChart, paintPin, type DrawnTile } from './chart-paint'
import { carriedChart, fromChart, keyOf, tilesIn, toChart, type ChartView } from './chart-view'
import { FIRST_LOOK, NEAR_LOOK } from './constants'
import { createSheet } from './sheet'

interface ChartProps {
  chart: Survey['chart']
  pin: Globe | null
  onPin(at: Globe): void
}

const ZOOM_STEP = 2
/** Squares kept in memory: a few screens of them. */
const KEPT = 60

/** A simple plan, where a touch puts the pin. Fingers move it, and so does a stroke of the Pencil or of the mouse. */
export function Chart({ chart, pin, onPin }: ChartProps) {
  const frame = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const board = useRef<ReturnType<typeof createBoard> | null>(null)
  const { tell, refusal } = useRefusal()
  const [isBusy, setIsBusy] = useState(false)
  const put = useRef(onPin)
  put.current = onPin

  useEffect(() => {
    const made = createBoard(frame.current!, canvas.current!, chart, { pin: (at) => put.current(at), trouble: tell, busy: setIsBusy })
    board.current = made
    return () => made.dispose()
  }, [chart, tell])
  useEffect(() => board.current?.show(pin), [pin, chart])

  return (
    <div className="around-chart">
      <div ref={frame} className="around-canvas" tabIndex={0} role="application" aria-label="Plan : touchez le lieu du bâtiment" onKeyDown={(event) => board.current?.key(event)}>
        <canvas ref={canvas} />
      </div>
      <div className="around-zoom">
        <button type="button" className="icon-button" aria-label="Agrandir" onClick={() => board.current?.zoom(ZOOM_STEP)}><Icon name="plus" /></button>
        <button type="button" className="icon-button" aria-label="Réduire" onClick={() => board.current?.zoom(1 / ZOOM_STEP)}><Icon name="minus" /></button>
      </div>
      <p className="around-credit">© les contributeurs d'OpenStreetMap, Overture Maps Foundation</p>
      {isBusy && <p className="around-wait" role="status">Le plan arrive…</p>}
      {refusal && <div className="around-wait">{refusal}</div>}
    </div>
  )
}

interface Told {
  pin(at: Globe): void
  trouble(reason: string | null): void
  busy(isBusy: boolean): void
}

const KEYS: Record<string, Spot> = { ArrowLeft: [80, 0], ArrowRight: [-80, 0], ArrowUp: [0, 80], ArrowDown: [0, -80] }

function createBoard(frame: HTMLElement, canvas: HTMLCanvasElement, chart: Survey['chart'], told: Told) {
  let view: ChartView = { at: toSquare(FIRST_LOOK.at), zoom: FIRST_LOOK.zoom }
  let pin: Spot | null = null
  let held: { view: ChartView; at: Spot } | null = null
  let stroke: { from: Spot; hasMoved: boolean } | null = null
  const ready = new Map<string, DrawnTile>()
  const asked = new Set<string>()
  const failed = new Set<string>()
  let isGone = false

  const sheet = createSheet(frame, canvas, (pen, size) => {
    const tiles = tilesIn(view, size)
    paintChart(pen, view, size, tiles, ready)
    if (pin) paintPin(pen, toChart(view, size, pin))
    for (const tile of tiles) void load(tile)
  })

  async function load(tile: Tile) {
    const key = keyOf(tile)
    if (ready.has(key) || asked.has(key) || failed.has(key)) return
    asked.add(key)
    told.busy(true)
    try {
      const found = drawn(await chart(tile))
      ready.set(key, found)
      for (const old of [...ready.keys()].slice(0, Math.max(0, ready.size - KEPT))) ready.delete(old)
      if (!isGone) told.trouble(null)
    } catch (error) {
      failed.add(key)
      if (!isGone) told.trouble(error instanceof Error ? error.message : String(error))
    }
    asked.delete(key)
    if (isGone) return
    told.busy(asked.size > 0)
    sheet.ask()
  }

  function look(next: ChartView) {
    view = next
    // What failed is asked again once the plan moves.
    failed.clear()
    sheet.ask()
  }

  const hold = (at: Spot) => { held = { view, at } }
  const carry = (at: Spot, factor: number) => { if (held) look(carriedChart(held.view, sheet.size(), held.at, at, factor)) }
  const put = (at: Spot) => told.pin(fromSquare(fromChart(view, sheet.size(), at) as [number, number]))

  const hands = listen(frame, {
    hover: () => undefined,
    down(at) {
      stroke = { from: at, hasMoved: false }
      hold(at)
    },
    move(at) {
      if (!stroke) return
      stroke.hasMoved ||= Math.hypot(at[0] - stroke.from[0], at[1] - stroke.from[1]) > TAP.move
      if (stroke.hasMoved) carry(at, 1)
    },
    up(at) {
      if (stroke && !stroke.hasMoved) put(at)
      stroke = null
    },
    abandon: () => { stroke = null },
    tap: put,
    twice: (at) => look(carriedChart(view, sheet.size(), at, at, ZOOM_STEP)),
    press: () => undefined,
    hold, carry,
    letGo: () => { held = null },
    putBack: () => { if (held) look(held.view) },
    wheel: (at, factor) => look(carriedChart(view, sheet.size(), at, at, factor)),
    fingerDraws: () => false,
    isSliding: () => false,
  })

  const middle = (): Spot => [sheet.size().width / 2, sheet.size().height / 2]
  const zoom = (factor: number) => look(carriedChart(view, sheet.size(), middle(), middle(), factor))
  return {
    /** A pin that is out of sight, such as one from an address, brings the plan to it. */
    show(at: Globe | null) {
      pin = at && toSquare(at)
      if (!pin) return sheet.ask()
      const { width, height } = sheet.size()
      const [x, y] = toChart(view, { width, height }, pin)
      if (width === 0 || x < 0 || y < 0 || x > width || y > height) look({ at: pin, zoom: Math.max(view.zoom, NEAR_LOOK) })
      else sheet.ask()
    },
    zoom,
    key(event: React.KeyboardEvent) {
      const by = KEYS[event.key]
      if (by) look(carriedChart(view, sheet.size(), [0, 0], by, 1))
      else if (event.key === '+' || event.key === '=') zoom(ZOOM_STEP)
      else if (event.key === '-') zoom(1 / ZOOM_STEP)
      else if (event.key === 'Enter') put(middle())
      else return
      event.preventDefault()
    },
    dispose() {
      isGone = true
      hands.dispose()
      sheet.dispose()
    },
  }
}
