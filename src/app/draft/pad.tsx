import { useEffect, useRef, useState } from 'react'
import type { GlobalValue, Id } from '../../core/types'
import { known } from '../../core/values'
import { isDoubtful, read, tooLarge, typeset, UNIT, written, type Range, type Unit } from '../number'
import { useBoard, useBench } from './bench'
import { Doubt } from '../parts/doubt'
import { Icon } from '../parts/icons'
import { Sign } from './icons'

/** A value that waits for its figures. */
export type Asked =
  /** One of the figures of what is being drawn. They stay together, so that one can go from the length to the angle. */
  | { kind: 'entry'; field: string; typed?: string }
  | {
      kind: 'value'
      label: string
      unit: Unit
      value: number | null
      /** It can be below zero, such as an angle or the distance from a level. */
      isSigned?: boolean
      /** The field that asks, under which the figures open. */
      from: HTMLElement
      /** Shared values that can be followed instead, and the one that is followed. */
      shared?: readonly GlobalValue[]
      followed?: Id
      follow?(id: Id): void
      /** Where it asks whether the figure was typed in centimetres. */
      doubtful?: Range
      give(value: number): string | null
      /** Leaves the value unknown. */
      forget?(): void
    }

interface FiguresProps {
  label: string
  unit: Unit
  value: number | null
  typed?: string | undefined
  isSigned: boolean
  doubtful?: Range | undefined
  /** Gives the reason in French when the value is refused, or null. */
  onGive(value: number): string | null
  onClose(): void
  /** What is typed so far, or null when it is not a number. */
  onType?(value: number | null): void
  /** What stands above the figures already names the value. */
  isNamed?: boolean
  children?: React.ReactNode
}

const KEYS = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '±', '0', ',']
const NAMES: Record<string, string> = { '±': 'Changer de signe', ',': 'Virgule' }

/** Figures large enough for the Pencil and the finger. The keyboard of the tablet stays closed, and a real one works too. */
export function Figures({ label, unit, value, typed = '', isSigned, doubtful, onGive, onClose, onType, isNamed = false, children }: FiguresProps) {
  const [text, setText] = useState(typed)
  const [refusal, setRefusal] = useState<string | null>(null)
  /** What was typed, until the architect says in which unit. */
  const [doubt, setDoubt] = useState<number | null>(null)
  const pad = useRef<HTMLDivElement>(null)
  useEffect(() => pad.current?.focus({ preventScroll: true }), [])
  const typedValue = read(text.replace(/,$/, ''))
  useEffect(() => onType?.(typedValue !== null && tooLarge(typedValue, unit) === null ? typedValue : null), [onType, typedValue, unit])

  function press(key: string) {
    setRefusal(null)
    setDoubt(null)
    setText((before) => {
      if (key === '±') return !isSigned ? before : before.startsWith('−') ? before.slice(1) : `−${before}`
      if (key === ',') return before.includes(',') || unit === 'count' ? before : `${before === '' || before === '−' ? `${before}0` : before},`
      return key === 'back' ? before.slice(0, -1) : before + key
    })
  }

  function validate() {
    if (text === '') return onClose()
    if (typedValue === null) return setRefusal('Il faut un nombre, par exemple 2,40.')
    const reason = tooLarge(typedValue, unit)
    if (reason !== null) setRefusal(reason)
    else if (isDoubtful(typedValue, unit, doubtful)) setDoubt(typedValue)
    else give(typedValue)
  }

  function give(next: number) {
    setDoubt(null)
    const reason = onGive(next)
    if (reason === null) onClose()
    else setRefusal(reason)
  }

  function type(event: React.KeyboardEvent) {
    if (event.metaKey || event.ctrlKey) return
    const key = event.key === '.' ? ',' : event.key === '-' ? '±' : event.key === 'Backspace' || event.key === 'Delete' ? 'back' : event.key
    if (/^[0-9±,]$|^back$/.test(key)) press(key)
    else if (key === 'Escape') onClose()
    else if (key === 'Enter' && (event.target === pad.current)) validate()
    else return
    event.preventDefault()
  }

  return (
    <div ref={pad} className="draft-figures" role="dialog" aria-label={label} tabIndex={-1} onKeyDown={type}>
      {children}
      <div className="draft-figure">
        {!isNamed && <span className="draft-figure-name">{label}</span>}
        <output aria-label="Valeur tapée">
          {text === '' ? <span className="is-before">{value === null ? 'à préciser' : written(value, unit)}</span> : text}
          {UNIT[unit] && <small>{UNIT[unit]}</small>}
        </output>
      </div>
      {refusal && <p className="refusal" role="alert">{typeset(refusal)}</p>}
      {doubt !== null && doubtful && <Doubt value={doubt} range={doubtful} onAnswer={give} />}
      <div className="draft-keys">
        {KEYS.map((key) => <button key={key} type="button" aria-label={NAMES[key]} disabled={(key === ',' && unit === 'count') || (key === '±' && !isSigned)} onClick={() => press(key)}>{key}</button>)}
      </div>
      <div className="draft-pad-end">
        <button type="button" aria-label="Effacer un chiffre" onClick={() => press('back')}><Sign name="erase" /></button>
        <button type="button" className="is-main" onClick={validate}>Valider</button>
      </div>
    </div>
  )
}

/** The figures, away from the hand or under the field that asks for them. */
export function Pad({ asked, isLeft, onGiven, onClose }: { asked: Asked; isLeft: boolean; onGiven(field: string): void; onClose(): void }) {
  return asked.kind === 'entry'
    ? <EntryPad key={asked.field} asked={asked} isLeft={isLeft} onGiven={onGiven} onClose={onClose} />
    : <ValuePad asked={asked} onClose={onClose} />
}

function EntryPad({ asked: { field, typed }, isLeft, onGiven, onClose }: { asked: Extract<Asked, { kind: 'entry' }>; isLeft: boolean; onGiven(field: string): void; onClose(): void }) {
  const { board, ask } = useBench()
  const entries = useBoard((state) => state.entries)
  const entry = entries.find((one) => one.field === field)
  const [given, setGiven] = useState<number | null>(null)
  const [stays, setStays] = useState<'start' | 'end'>('start')
  // What was being drawn is finished or forgotten.
  useEffect(() => { if (!entry) onClose() }, [entry, onClose])
  useEffect(() => board.preview(given === null ? null : { field, value: given, stays }), [board, field, given, stays])
  useEffect(() => () => board.preview(null), [board])
  if (!entry) return null
  const { label, unit, value, ends } = entry
  function give(next: number) {
    const reason = board.type(field, next, stays)
    if (reason === null) onGiven(field)
    return reason
  }
  return (
    <div className={`draft-pad ${isLeft ? 'is-left' : 'is-right'}`}>
      <Figures label={label} unit={unit} value={value} typed={typed} isSigned onGive={give} onClose={onClose} onType={setGiven} isNamed={entries.length > 1}>
        {entries.length > 1 && (
          <div className="draft-pad-tabs">
            {entries.map((one) => <button key={one.field} type="button" aria-pressed={one.field === field} onClick={() => ask({ kind: 'entry', field: one.field })}>{one.label}</button>)}
          </div>
        )}
        {ends && (
          <div className="draft-pad-ends" role="group" aria-label="Bout du mur qui ne bouge pas">
            <small>Reste en place</small>
            {(['start', 'end'] as const).map((end, i) => <button key={end} type="button" aria-pressed={stays === end} onClick={() => setStays(end)}>{ends[i]}</button>)}
          </div>
        )}
      </Figures>
    </div>
  )
}

/** In pixels, as in draft.css. */
const WIDTH = 272

function ValuePad({ asked, onClose }: { asked: Extract<Asked, { kind: 'value' }>; onClose(): void }) {
  const { label, unit, value, isSigned = false, doubtful, from, shared = [], followed, follow, give, forget } = asked
  const place = from.getBoundingClientRect()
  const around = from.closest('.draft')!.getBoundingClientRect()
  const left = Math.max(8, Math.min(place.left - around.left, around.width - WIDTH - 8))
  const leave = (does: () => void) => () => {
    does()
    onClose()
  }
  return (
    <div className="draft-pad" style={{ left, top: place.bottom - around.top + 1 }}>
      <Figures label={label} unit={unit} value={value} isSigned={isSigned} doubtful={doubtful} onGive={give} onClose={onClose}>
        {(shared.length > 0 || forget) && (
          <ul className="draft-shared">
            {forget && <li><button type="button" aria-pressed={value === null && followed === undefined} onClick={leave(forget)}>À préciser plus tard</button></li>}
            {shared.map(({ id, name, value: own, unit: of }) => {
              const figure = known(own)
              return (
                <li key={id}>
                  <button type="button" aria-pressed={id === followed} onClick={leave(() => follow?.(id))}>
                    <span>{name}</span><span className="figure">{figure === undefined ? '?' : `${written(figure, of)} ${UNIT[of]}`}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </Figures>
      <button type="button" className="icon-button draft-pad-close" aria-label="Fermer" onClick={onClose}><Icon name="close" /></button>
    </div>
  )
}
