import { useEffect, useRef, useState } from 'react'
import { useWorkshop } from '../context'

/** How far the thumb goes from the middle for full speed, compared with the radius of the pad. */
const REACH = 0.62
/** Around the middle, a thumb that rests does not walk. */
const REST = 0.12

/** Walks in the direction in which the thumb pushes. */
export function Pad() {
  const { stage } = useWorkshop()
  const [knob, setKnob] = useState<readonly [number, number]>([0, 0])
  const finger = useRef<number | null>(null)
  useEffect(() => () => stage.walk(0, 0), [stage])

  function follow(event: React.PointerEvent) {
    const { left, top, width } = event.currentTarget.getBoundingClientRect()
    const reach = (width / 2) * REACH
    const [x, y] = [(event.clientX - left - width / 2) / reach, (event.clientY - top - width / 2) / reach]
    const size = Math.hypot(x, y)
    const [dx, dy] = size > 1 ? [x / size, y / size] : [x, y]
    setKnob([dx, dy])
    // Slow near the middle, so that small steps are easy.
    const pace = size < REST ? 0 : Math.min(1, size)
    stage.walk(-dy * pace, dx * pace)
  }

  function rest() {
    finger.current = null
    setKnob([0, 0])
    stage.walk(0, 0)
  }

  return (
    <div
      className="pad" role="group" aria-label="Marcher"
      onPointerDown={(event) => {
        event.preventDefault()
        if (finger.current !== null) return
        finger.current = event.pointerId
        event.currentTarget.setPointerCapture(event.pointerId)
        follow(event)
      }}
      onPointerMove={(event) => { if (event.pointerId === finger.current) follow(event) }}
      onPointerUp={(event) => { if (event.pointerId === finger.current) rest() }}
      onPointerCancel={(event) => { if (event.pointerId === finger.current) rest() }}
    >
      <svg viewBox="-50 -50 100 100" aria-hidden="true">
        <path d="m-5-37 5-5 5 5M-5 37l5 5 5-5M-37-5l-5 5 5 5M37-5l5 5-5 5" />
        <circle r="17" cx={knob[0] * 50 * REACH} cy={knob[1] * 50 * REACH} />
      </svg>
    </div>
  )
}
