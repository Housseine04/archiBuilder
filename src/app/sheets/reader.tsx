import { useEffect, useMemo, useRef } from 'react'
import type { Point, Sheet } from '../../core/types'
import type { Box } from '../../plan/polygon'
import { measured } from '../../sheets/place'
import { metres } from '../../core/french'
import { notesOn, type Note } from '../../sheets/notes'
import { sizeOf } from '../../sheets/record'
import { useDesk, useWorkshop } from '../context'
import { typeset } from '../number'
import { Icon } from '../parts/icons'
import { useStore } from '../store'
import { comparedOn } from './differences'
import type { Drawer } from './drawer'
import { FigureForm } from './figure-form'
import { FingerSwitch } from './finger-switch'
import { boxOf, FLAT, fromSheet, toSheet } from './flat'
import type { Guest, Lightbox } from './lightbox'
import { clear, paintHandle, paintNote, paintTag, TABLE } from './marks'
import { Missing } from './missing'
import { createReading, middleOf } from './reading'
import { paintPlaced } from './sheet-picture'
import { SheetPanel } from './sheet-panel'
import { nameOf } from './shows'
import { Table } from './table'
import { useSheetPicture } from './use-picture'

interface ReaderProps {
  sheet: Sheet
  drawer: Drawer
  /** A place to show first, in the pixels of the sheet. */
  at: Point | null
  /** Its original was given back. */
  onRestored(): void
  /** How often that happened. */
  attempt: number
  onBack(): void
  onCorners(): void
  onAlign(): void
}

/** One sheet, large, with what was read on it. */
export function Reader({ sheet, drawer, at, attempt, onRestored, onBack, onCorners, onAlign }: ReaderProps) {
  const { desk } = useWorkshop()
  const project = useDesk((state) => state.project)
  const shown = useSheetPicture(drawer, sheet, attempt)
  const { state, failure, file } = useStore(shown, (one) => one)
  const lightbox = useRef<Lightbox>(null)
  const size = useMemo(() => sizeOf(sheet.size!), [sheet.size])
  const reading = useMemo(() => createReading(size, () => notesOn(desk.state.get().project, sheet.id)), [desk, sheet.id, size])
  const pointed = useStore(reading.state, (one) => one.pointed)
  const selected = useStore(reading.state, (one) => one.selected)
  const fingerDraws = useStore(reading.state, (one) => one.fingerDraws)

  const guest = useMemo((): Guest => ({
    ...reading.hands,
    box: () => boxOf(size),
    paint(pen, view, room, ratio) {
      clear(pen, room, TABLE)
      const { picture } = shown.get()
      const [left, top] = fromSheet(view, size, [0, 0])
      pen.fillStyle = '#fff'
      pen.fillRect(left, top, size.width * view.scale / 1000, size.height * view.scale / 1000)
      if (picture) paintPlaced(pen, picture, FLAT, view, ratio)
      const { project: now } = desk.state.get()
      const { pointed: places, selected: chosen } = reading.state.get()
      const onScreen = (at: readonly (readonly [number, number])[]) => at.map((place) => fromSheet(view, size, place))
      // The chosen one is over the others, and its text comes before theirs.
      const notes = notesOn(now, sheet.id).sort((a, b) => Number(b.id === chosen) - Number(a.id === chosen))
        .flatMap((one) => (one.at ? [{ at: onScreen(one.at), look: { text: one.text, isStrong: one.id === chosen, isApart: comparedOn(now, one)?.isApart ?? false } }] : []))
      for (const { at, look } of notes.toReversed()) paintNote(pen, at, look)
      const texts: Box[] = []
      for (const { at, look } of notes) paintTag(pen, at, look, texts)
      // A wall or a name that was seen there has no figure.
      if (at && chosen === null && !places) paintNote(pen, onScreen([at]), { text: '', isStrong: true, isApart: false })
      if (!places) return
      const scale = now.sheets[sheet.id]?.placed?.metresPerPixel
      const length = places.length === 2 && scale !== undefined ? metres(Math.round(measured(scale, places) * 100) / 100) : ''
      const look = { text: length, isStrong: true, isApart: false }
      paintNote(pen, onScreen(places), look)
      paintTag(pen, onScreen(places), look)
      if (places.length === 2) for (const at of onScreen(places)) paintHandle(pen, at, reading.hands.glass(view) !== null)
    },
    rest(view, room, ratio) {
      const [left, top] = toSheet(view, size, [0, 0]).map((at) => Math.max(0, Math.floor(at))) as [number, number]
      const [right, bottom] = toSheet(view, size, [room.width, room.height])
      const part = { left, top, width: Math.min(size.width, Math.ceil(right)) - left, height: Math.min(size.height, Math.ceil(bottom)) - top }
      shown.get().picture?.sharpen(part, (view.scale / 1000) * ratio)
    },
  }), [desk, reading, shown, sheet.id, size, at])

  function look(one: Note | null) {
    reading.state.set({ selected: one?.id ?? null, pointed: null })
    if (one?.at) lightbox.current?.centre(...middleOf(size, one.at))
  }
  // Asked from elsewhere in the app, the place of a value is shown at once.
  useEffect(() => {
    if (!at) return
    const note = notesOn(desk.state.get().project, sheet.id).find((one) => one.at?.some((place) => place[0] === at[0] && place[1] === at[1]))
    reading.state.set({ selected: note?.id ?? null, pointed: null })
    lightbox.current?.find(...middleOf(size, note?.at ?? [at]))
  }, [at, guest])

  return (
    <div className="sheets-reader">
      <header className="sheets-header">
        <button type="button" className="icon-button sheets-back" aria-label="Toutes les feuilles" onClick={onBack}><Icon name="back" /></button>
        <h2>{sheet.name}<small>{nameOf(project, sheet.shows)}</small></h2>
        <FingerSwitch isOn={fingerDraws} onChange={(next) => reading.state.set({ fingerDraws: next })} />
      </header>
      <div className="sheets-desk">
        <Table label={`${sheet.name}, touchez un chiffre pour le noter`} guest={guest} stores={[shown, reading.state, desk.state]} onReady={(made) => { lightbox.current = made }}>
          {state === 'missing' && <Missing sheet={sheet} drawer={drawer} onRestored={onRestored} />}
          {(state === 'waiting' || state === 'failed') && <p className="sheets-state" role={state === 'failed' ? 'alert' : 'status'}>{typeset(state === 'waiting' ? 'Ouverture de la feuille' : failure ?? '')}</p>}
        </Table>
        {pointed
          ? <FigureForm key={pointed.length} sheet={sheet} at={pointed} onDone={(made) => reading.state.set({ pointed: null, selected: made })} />
          : <SheetPanel sheet={sheet} file={file} selected={selected} onSelect={look} onCorners={onCorners} onAlign={onAlign} />}
      </div>
    </div>
  )
}

