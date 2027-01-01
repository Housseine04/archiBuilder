import { useEffect } from 'react'
import type { LandBoard, LandBoardState } from '../../edit/land'
import { figureText } from '../draft/overlay'
import { Figures } from '../draft/pad'
import { Icon } from '../parts/icons'

/** The figure that is being typed, and what was typed before its field opened. */
export interface AskedFigure {
  field: string
  typed?: string
}

interface DockProps {
  board: LandBoard
  state: LandBoardState
  asked: AskedFigure | null
  onAsk(field: string): void
  isBusy: boolean
  isHigh: boolean
}

/** The figures of what is being drawn or was just drawn, and the way to finish without a keyboard. */
export function Dock({ board, state: { entries, isDrawing }, asked, onAsk, isBusy, isHigh }: DockProps) {
  if (entries.length === 0 && !isDrawing) return null
  return (
    <div className={`draft-dock${isBusy ? ' is-quiet' : ''}${isHigh ? ' is-high' : ''}`} role="group" aria-label="Chiffres">
      {entries.map(({ field, label, unit, value }) => (
        <button key={field} type="button" className={`draft-slot${value === null ? ' is-asked' : ''}`} aria-expanded={asked?.field === field} onClick={() => onAsk(field)}>
          <small>{label}</small><span>{value === null ? 'à préciser' : figureText(value, unit)}</span>
        </button>
      ))}
      {isDrawing && (
        <>
          <button type="button" className="draft-dock-act" onClick={board.back}><Icon name="undo" /><span>Point précédent</span></button>
          <button type="button" className="draft-dock-act is-main" onClick={board.finish}><Icon name="check" />Terminer</button>
        </>
      )}
    </div>
  )
}

/** Large figures beside the plan, so that the keyboard of the tablet stays closed. */
export function LandPad({ board, state: { entries, isDrawing }, asked: { field, typed }, onAsk, onClose }: { board: LandBoard; state: LandBoardState; asked: AskedFigure; onAsk(field: string): void; onClose(): void }) {
  const entry = entries.find((one) => one.field === field)
  // What was being drawn is finished or forgotten.
  useEffect(() => { if (!entry) onClose() }, [entry, onClose])
  if (!entry) return null
  const forget = () => {
    if (entry.value !== null) board.type(field, null)
    onClose()
  }
  return (
    <div className="draft-pad is-right">
      <Figures key={field} label={entry.label} unit={entry.unit} value={entry.value} typed={typed} isSigned onGive={(next) => board.type(field, next)} onClose={onClose} isNamed={entries.length > 1}>
        {entries.length > 1 && (
          <div className="draft-pad-tabs">
            {entries.map((one) => <button key={one.field} type="button" aria-pressed={one.field === field} onClick={() => onAsk(one.field)}>{one.label}</button>)}
          </div>
        )}
        {!isDrawing && <ul className="draft-shared"><li><button type="button" onClick={forget}>Je ne sais pas</button></li></ul>}
      </Figures>
    </div>
  )
}
