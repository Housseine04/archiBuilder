import { useEffect, useRef, useState } from 'react'
import { isDoubtful, read, stepOf, tooLarge, typeset, UNIT, written, type Range, type Unit } from '../number'
import { Doubt } from './doubt'
import { Icon } from './icons'

interface NumberFieldProps {
  label: string
  /** Null while it is unknown. */
  value: number | null
  unit: Unit
  /** Gives the reason in French when the value is refused, or null. */
  onChange(value: number): string | null
  /** A second line under the name. */
  note?: string | undefined
  /** What else can be done with the value. The note then goes beside it. */
  action?: React.ReactNode
  /** Opens what there is to know about the value: its name becomes a button. */
  onOpen?: (() => void) | undefined
  /** Without buttons, for an answer that has no value to start from. */
  isPlain?: boolean
  /** May be below zero: a pad of figures has no minus sign. */
  isSigned?: boolean
  /** What an empty field stands for: unknown, unless it says otherwise. */
  empty?: string | undefined
  /** An emptied field makes the value unknown again. Without it, the value comes back. */
  onClear?: (() => string | null) | undefined
  /** Where it asks whether the figure was typed in centimetres. */
  doubtful?: Range | undefined
}

/** Held down, a button goes on by itself after this time, then at this pace, in milliseconds. */
const HOLD = { first: 380, next: 70 }

<<<<<<< ours
export function NumberField({ label, value, unit, onChange, note, action, onOpen, isPlain, empty, onClear, doubtful }: NumberFieldProps) {
=======
export function NumberField({ label, value, unit, onChange, note, action, onOpen, isPlain, isSigned, empty, onClear }: NumberFieldProps) {
>>>>>>> theirs
  const [draft, setDraft] = useState<string | null>(null)
  const [refusal, setRefusal] = useState<string | null>(null)
  /** What was typed, until the architect says in which unit. */
  const [doubt, setDoubt] = useState<number | null>(null)
  const held = useRef<{ value: number; timer: number } | null>(null)
  const shown = draft ?? (value === null ? '' : written(value, unit))

  // A new value from elsewhere, such as an undo, replaces what was refused here.
  useEffect(() => forget(), [value])
  useEffect(() => () => clearTimeout(held.current?.timer), [])

  function forget() {
    setDraft(null)
    setRefusal(null)
    setDoubt(null)
  }

  function give(next: number) {
    setDoubt(null)
    const reason = next === value ? null : (tooLarge(next, unit) ?? onChange(next))
    setRefusal(reason)
    setDraft(reason === null ? null : written(next, unit))
  }

  function commit() {
    if (draft === null || refusal !== null || doubt !== null) return
    const typed = read(draft)
    if (typed !== null && typed !== value && tooLarge(typed, unit) === null && isDoubtful(typed, unit, doubtful)) setDoubt(typed)
    else if (typed !== null) give(typed)
    else if (draft.trim() === '') {
      setDraft(null)
      if (value !== null) setRefusal(onClear?.() ?? null)
    } else setRefusal('Il faut un nombre, par exemple 2,40.')
  }

  const moved = (from: number, by: 1 | -1) => {
    const step = stepOf(value, unit)
    return Math.round((from + by * step) * 1000) / 1000
  }
  const start = () => (draft === null ? null : read(draft)) ?? value ?? 0

  function press(event: React.PointerEvent<HTMLButtonElement>, by: 1 | -1) {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    const go = (time: number) => window.setTimeout(() => {
      if (!held.current) return
      const next = moved(held.current.value, by)
      held.current = { value: next, timer: go(HOLD.next) }
      setRefusal(null)
      setDraft(written(next, unit))
    }, time)
    held.current = { value: moved(start(), by), timer: go(HOLD.first) }
    setRefusal(null)
    setDraft(written(held.current.value, unit))
  }

  /** A long press is one change, so it is taken back in one step. */
  function release(isKept: boolean) {
    if (!held.current) return
    clearTimeout(held.current.timer)
    const { value: next } = held.current
    held.current = null
    if (isKept) give(next)
    else setDraft(null)
  }

  const step = (by: 1 | -1) => (
    <button
      type="button" className="step" aria-label={`${by > 0 ? 'Augmenter' : 'Diminuer'} : ${label}`}
      onPointerDown={(event) => press(event, by)} onPointerUp={() => release(true)} onPointerCancel={() => release(false)}
      // The keyboard and assistive tools click without a pointer.
      onClick={(event) => { if (event.detail === 0) give(moved(start(), by)) }}
    >
      <Icon name={by > 0 ? 'plus' : 'minus'} />
    </button>
  )

  return (
    <div className={`number${refusal || doubt !== null ? ' is-refused' : ''}`}>
      <div className="number-name">{onOpen ? <button type="button" className="number-open" aria-label={`Plus sur : ${label}`} onClick={onOpen}>{label}<Icon name="next" /></button> : label}{note && !action && <small>{note}</small>}</div>
      <div className="number-control">
        {!isPlain && step(-1)}
        <label className={`number-entry${empty === undefined ? '' : ' has-word'}`}>
          <input
<<<<<<< ours
            type="text" inputMode={value !== null && value < 0 ? 'text' : 'decimal'} enterKeyHint="done" autoComplete="off" aria-label={label} aria-invalid={refusal !== null || doubt !== null}
=======
            type="text" inputMode={isSigned || (value !== null && value < 0) ? 'text' : 'decimal'} enterKeyHint="done" autoComplete="off" aria-label={label} aria-invalid={refusal !== null}
>>>>>>> theirs
            value={shown} placeholder={value === null ? empty ?? '?' : undefined}
            // Room for the longest figure, so that the unit stays beside it.
            size={Math.max(4, shown.length)}
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => { forget(); setDraft(event.target.value) }}
            onBlur={commit}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                // The figure is confirmed, not the form around it.
                event.preventDefault()
                commit()
              }
              else if (event.key === 'Escape' && (draft !== null || refusal !== null)) { event.stopPropagation(); forget() }
              else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') { event.preventDefault(); give(moved(start(), event.key === 'ArrowUp' ? 1 : -1)) }
            }}
          />
          {UNIT[unit] && <span aria-hidden="true">{UNIT[unit]}</span>}
        </label>
        {!isPlain && step(1)}
      </div>
      {refusal && <p className="refusal" role="alert">{typeset(refusal)}</p>}
      {doubt !== null && doubtful && <Doubt value={doubt} range={doubtful} onAnswer={give} />}
      {action && <div className="number-foot"><small>{note}</small>{action}</div>}
    </div>
  )
}
