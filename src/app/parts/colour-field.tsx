import { useEffect, useRef } from 'react'

interface ColourFieldProps {
  label: string
  /** As "#9c4a35". Null when there is none, or when several elements differ. */
  value: string | null
  /** What is said in place of a colour. */
  none?: string
  /** Told once, when the colour is chosen, and not of every colour passed on the way. */
  onChange(colour: string): void
}

/** What the field of the browser shows while there is no colour. */
const NONE = '#ffffff'

export function ColourField({ label, value, none, onChange }: ColourFieldProps) {
  const input = useRef<HTMLInputElement>(null)
  const chosen = useRef(onChange)
  chosen.current = onChange
  // The browser says « change » at the end. React would answer to each « input ».
  useEffect(() => {
    const element = input.current!
    const change = () => chosen.current(element.value)
    element.addEventListener('change', change)
    return () => element.removeEventListener('change', change)
  }, [value])
  return <label className="field"><span>{label}{value === null && none && <small>{none}</small>}</span><input ref={input} key={value} type="color" className={value === null ? 'is-none' : undefined} defaultValue={value ?? NONE} /></label>
}
