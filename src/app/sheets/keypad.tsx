import { useEffect, useRef } from 'react'
import { Sign } from '../draft/icons'

interface KeypadProps {
  label: string
  unit: string
  /** As it is typed: "12,4". */
  text: string
  isSigned: boolean
  onChange(text: string): void
  onEnter(): void
}

const KEYS = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '±', '0', ',']
const NAMES: Record<string, string> = { '±': 'Changer de signe', ',': 'Virgule' }

/** What a key makes of the figures that are already there. */
export function pressed(text: string, key: string): string {
  if (key === 'back') return text.slice(0, -1)
  if (key === '±') return text.startsWith('−') ? text.slice(1) : `−${text}`
  if (key === ',') return text.includes(',') ? text : `${/\d/.test(text) ? text : `${text}0`},`
  return text + key
}

/** Figures large enough for the Pencil and the finger. The keyboard of the tablet stays closed, and a real one works too. */
export function Keypad({ label, unit, text, isSigned, onChange, onEnter }: KeypadProps) {
  const pad = useRef<HTMLDivElement>(null)
  useEffect(() => pad.current?.focus({ preventScroll: true }), [])

  function type(event: React.KeyboardEvent) {
    if (event.metaKey || event.ctrlKey || event.altKey) return
    const key = event.key === '.' ? ',' : event.key === '-' ? '±' : event.key === 'Backspace' ? 'back' : event.key
    if (key === 'Enter' && event.target === pad.current) onEnter()
    else if (/^([0-9,]|back)$/.test(key) || (key === '±' && isSigned)) onChange(pressed(text, key))
    else return
    event.preventDefault()
  }

  return (
    <div ref={pad} className="sheets-keypad" role="group" aria-label={label} tabIndex={-1} onKeyDown={type}>
      <div className="sheets-typed">
        <span>{label}</span>
        <output aria-label="Valeur tapée">{text === '' ? <i>à taper</i> : text} <small>{unit}</small></output>
        <button type="button" className="icon-button" aria-label="Effacer un chiffre" disabled={text === ''} onClick={() => onChange(pressed(text, 'back'))}><Sign name="erase" /></button>
      </div>
      <div className="sheets-keys">
        {KEYS.map((key) => <button key={key} type="button" aria-label={NAMES[key]} disabled={key === '±' && !isSigned} onClick={() => onChange(pressed(text, key))}>{key}</button>)}
      </div>
    </div>
  )
}
