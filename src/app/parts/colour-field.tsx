import { useEffect, useReducer, useRef } from 'react'
import { createResting, type Resting } from './resting'

interface ColourFieldProps {
  label: string
  /** As "#9c4a35". Null when there is none, or when several elements differ. */
  value: string | null
  /** What is said in place of a colour. */
  none?: string
  /** Told once the colour is chosen, and not of every colour passed on the way. */
  onChange(colour: string): void
}

/** What the field of the browser shows while there is no colour. */
const NONE = '#ffffff'
/** In milliseconds. */
const REST = 300

export function ColourField({ label, value, none, onChange }: ColourFieldProps) {
  const input = useRef<HTMLInputElement>(null)
  const chosen = useRef(onChange)
  chosen.current = onChange
  const resting = useRef<Resting<string>>(null)
  const [told, tell] = useReducer((count: number) => count + 1, 0)
  // React would answer to each « input ». Safari says « change » at every colour too, as long as its picker is open.
  useEffect(() => {
    const element = input.current!
    const colours = createResting<string>(REST, tell)
    resting.current = colours
    const change = () => colours.pass(element.value, chosen.current)
    element.addEventListener('change', change)
    element.addEventListener('blur', colours.settle)
    return () => {
      element.removeEventListener('change', change)
      element.removeEventListener('blur', colours.settle)
      colours.settle()
    }
  }, [])
  // The field is never made again, which would close its picker: it takes the colour of the project, except while one is on its way.
  useEffect(() => {
    if (!resting.current?.isWaiting) input.current!.value = value ?? NONE
  }, [value, told])
  return <label className="field"><span>{label}{value === null && none && <small>{none}</small>}</span><input ref={input} type="color" className={value === null ? 'is-none' : undefined} defaultValue={value ?? NONE} /></label>
}
