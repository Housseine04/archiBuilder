import type { Point } from '../../core/types'
import { useRoof } from './work'

/** How far the figure stands from its line, and half of a tick, in the units of the pictures. */
const AWAY = 6
const TICK = 3.5

interface MeasureProps {
  from: Point
  to: Point
  /** The label of the field that gives it: the line stands out while this field is in use. */
  name: string
  /** Null while the value is unknown. */
  text: string | null
  /** On which side of the line the figure stands, as one goes from its start to its end. */
  side?: 'left' | 'right'
}

/** What a value measures in a picture: a line with its figure. */
export function Measure({ from, to, name, text, side = 'left' }: MeasureProps) {
  const { asked } = useRoof()
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1
  const [x, y] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length]
  // y goes down: the left of the line is then (y, -x).
  const out: Point = side === 'left' ? [y, -x] : [-y, x]
  const tick = ([px, py]: Point) => `M${px - (x + y) * TICK} ${py - (y - x) * TICK}L${px + (x + y) * TICK} ${py + (y - x) * TICK}`
  const isLevel = Math.abs(out[1]) > Math.abs(out[0])
  return (
    <g className={`roof-measure${text === null ? ' is-waiting' : ''}${asked === name ? ' is-asked' : ''}`}>
      <path d={`M${from[0]} ${from[1]}L${to[0]} ${to[1]}${tick(from)}${tick(to)}`} />
      <text
        x={(from[0] + to[0]) / 2 + out[0] * AWAY} y={(from[1] + to[1]) / 2 + out[1] * AWAY} dy={isLevel ? (out[1] > 0 ? 11 : 0) : 4.5}
        textAnchor={isLevel ? 'middle' : out[0] > 0 ? 'start' : 'end'}
      >{text ?? '?'}</text>
    </g>
  )
}
