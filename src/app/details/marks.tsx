import type { LayerRole } from '../../core/types'
import { decimal } from '../../core/french'
import { SKETCH, type Frame } from './sketch'

/** Half the length of the stroke at the end of a dimension. */
const TICK = 3.5
/** Width of one turn of the insulation sign. */
const TURN = 11

/** What is written for a figure, or « ? » while it waits. */
export const figureText = (value: number | undefined) => (value === undefined ? '?' : decimal(value))

interface DimensionProps {
  /** In the units of the picture. */
  from: number
  to: number
  at: number
  text: string
  isOpen?: boolean
}

/** A length between two strokes, with its figure above it. */
export function Across({ from, to, at, text, isOpen = false }: DimensionProps) {
  const [left, right] = [Math.min(from, to), Math.max(from, to)]
  return (
    <g className={`dimension${isOpen ? ' is-open' : ''}`}>
      <path d={`M${left} ${at}H${right}${tick(left, at)}${tick(right, at)}`} />
      {(right - left >= SKETCH.figure || isOpen) && <text x={(left + right) / 2} y={at - 5}>{text}</text>}
    </g>
  )
}

/** A height between two strokes. Its figure is written beside it, on the left or on the right. */
export function Upwards({ from, to, at, text, isOpen = false, side }: DimensionProps & { side: 'left' | 'right' }) {
  const [top, bottom] = [Math.min(from, to), Math.max(from, to)]
  return (
    <g className={`dimension${isOpen ? ' is-open' : ''}`}>
      <path d={`M${at} ${top}V${bottom}${tick(at, top)}${tick(at, bottom)}`} />
      {bottom - top >= 10 && <text x={at + (side === 'left' ? -6 : 6)} y={(top + bottom) / 2 + 4.5} className={side === 'left' ? 'is-before' : 'is-after'}>{text}</text>}
    </g>
  )
}

const tick = (x: number, y: number) => `M${x - TICK} ${y + TICK}l${2 * TICK} ${-2 * TICK}`

/** A level, with the sign that drawings give it. */
export function LevelMark({ y, name, from, to }: { y: number; name: string; from: number; to: number }) {
  return (
    <g className="level-mark">
      <path d={`M${from} ${y}H${to}`} />
      <path className="level-sign" d={`M${from + 3} ${y}l4.5-6h-9z`} />
      <text x={from + 12} y={y - 4}>{name}</text>
    </g>
  )
}

interface MaterialProps {
  role: LayerRole
  x: number
  y: number
  width: number
  height: number
  /** Its thickness is not known. */
  isOpen?: boolean
}

/** A layer that is cut, as the sections draw it. Its thickness is the smaller side of a wall and the height of a floor. */
export function Material({ role, x, y, width, height, isOpen = false, along = 'up' }: MaterialProps & { along?: 'up' | 'across' }) {
  const sign = role !== 'insulation' || isOpen ? null : zigzag(x, y, width, height, along)
  return (
    <g className={`material is-${role}${isOpen ? ' is-open' : ''}`}>
      <rect x={x} y={y} width={width} height={height} />
      {sign && <path d={sign} />}
      {isOpen && <text x={x + width / 2} y={y + height / 2 + 4.5}>?</text>}
    </g>
  )
}

function zigzag(x: number, y: number, width: number, height: number, along: 'up' | 'across'): string {
  const [long, thick] = along === 'up' ? [height, width] : [width, height]
  const count = Math.max(2, Math.round(long / Math.min(TURN, Math.max(4, thick * 0.55))))
  return Array.from({ length: count + 1 }, (_, i) => {
    const [go, side] = [(long * i) / count, i % 2 === 0 ? 0 : thick]
    return `${i === 0 ? 'M' : 'L'}${along === 'up' ? `${x + side} ${y + go}` : `${x + go} ${y + side}`}`
  }).join('')
}

/** A rectangle of metres, for an SVG. */
export const rect = ({ x, y }: Frame, [left, right]: readonly [number, number], [low, high]: readonly [number, number]) =>
  ({ x: x(left), y: y(high), width: x(right) - x(left), height: y(low) - y(high) })
