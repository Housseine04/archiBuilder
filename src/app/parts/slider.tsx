import { useRef } from 'react'

interface SliderProps {
  label: string
  value: number
  min: number
  max: number
  step: number
  /** What is written beside the name. */
  text: string
  onChange(value: number): void
}

/** The finger or the Pencil can start anywhere on it: Safari only moves the button of its own sliders. */
export function Slider({ label, value, min, max, step, text, onChange }: SliderProps) {
  const track = useRef<HTMLDivElement>(null)
  const share = max > min ? (Math.min(max, Math.max(min, value)) - min) / (max - min) : 0

  function follow(event: React.PointerEvent) {
    const { left, width } = track.current!.getBoundingClientRect()
    const wanted = min + Math.min(1, Math.max(0, (event.clientX - left) / width)) * (max - min)
    const next = Math.min(max, Math.max(min, Math.round(wanted / step) * step))
    if (next !== value) onChange(Math.round(next * 1000) / 1000)
  }

  return (
    <div className="slider">
      <div className="slider-name"><span>{label}</span><output>{text}</output></div>
      <div
        className="slider-touch"
        onPointerDown={(event) => {
          if (event.button !== 0) return
          event.preventDefault()
          event.currentTarget.setPointerCapture(event.pointerId)
          event.currentTarget.querySelector('input')?.focus({ preventScroll: true })
          follow(event)
        }}
        onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) follow(event) }}
      >
        <input type="range" aria-label={label} aria-valuetext={text} min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} />
        <div className="slider-track" ref={track}><div className="slider-fill" style={{ width: `${share * 100}%` }} /><div className="slider-knob" style={{ left: `${share * 100}%` }} /></div>
      </div>
    </div>
  )
}
