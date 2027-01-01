import { useRef, useState } from 'react'
import type { Opening, Project } from '../../core/types'
import { given } from '../sharing'
import type { Run } from './detail'
import { Across, figureText, LevelMark, rect, Upwards } from './marks'
import { placePart } from './opening-commands'
import { openingPicture, pulledTo, withPulled, type OpeningPicture, type Pulled } from './opening-picture'
import { frameOf, SKETCH, type Frame } from './sketch'

/** The tallest that the opening is drawn, and the wall that is seen over it. */
const [TALLEST, OVER] = [168, 20]
/** Radius of what a hand pulls, and the square around it where a finger finds it: still 44 pixels on a phone, where the picture is smaller. */
const [KNOB, TOUCH] = [7, 48]
/** From the opening to the figures beside it. */
const BESIDE = 14
/** Between the two rows of figures, so that no knob touches the lower ones. */
const ROWS = 29

interface WindowPictureProps {
  project: Project
  opening: Opening
  run: Run
}

/** An opening as its façade shows it. What divides it unequally is moved by hand, or by the fields beside it. */
export function WindowPicture({ project, opening, run }: WindowPictureProps) {
  const [pulled, setPulled] = useState<Pulled | null>(null)
  const picture = openingPicture(project, pulled ? withPulled(opening, pulled) : opening)
  const { width, height, floor, ledge, uprights, bars, isWidthOpen, isHeightOpen } = picture

  // A level far from the opening would make it too small to be seen.
  const levels = picture.levels.filter(({ at }) => at > -height && at < 2 * height)
  const low = Math.min(0, floor ?? 0, ledge?.low ?? 0, ...levels.map(({ at }) => at))
  const high = Math.max(height, ...levels.map(({ at }) => at))
  const across = SKETCH.width - 2 * SKETCH.side
  const tall = Math.min(TALLEST, (across * (high - low)) / width)
  const under = 10 + SKETCH.row + (uprights.length > 0 ? ROWS : 0)
  const size = OVER + tall + under
  const frame = frameOf({ left: 0, right: width, low, high }, { width: SKETCH.width, height: size, side: SKETCH.side, above: OVER, below: under })
  const { x, y } = frame
  const chain = y(low) + SKETCH.row

  const pull = (next: Pulled | null, isKept: boolean) => {
    setPulled(isKept ? null : next)
    if (next && isKept) run(`${next.field === 'mullions' ? 'Montant' : 'Traverse'} : ${figureText(next.at)} m`, placePart(opening, next.field, next.index, given(next.at)))
  }
  const knob = (field: Pulled['field'], index: number) => ({ picture, frame, field, index, onPull: pull })
  const isFree = (field: Pulled['field'], index: number) => !('global' in opening[field]![index]!)

  return (
    <svg className="sketch" viewBox={`0 0 ${SKETCH.width} ${size}`} role="img" aria-label="L'ouverture vue de face">
      <rect className="sketch-wall" x={0} y={0} width={SKETCH.width} height={y(floor ?? low)} />
      {floor !== null && <path className="sketch-ground" d={`M0 ${y(floor)}H${SKETCH.width}`} />}
      <Face picture={picture} frame={frame} />
      {ledge && <rect className="sketch-ledge" {...rect(frame, [ledge.left, ledge.right], [ledge.low, ledge.high])} />}
      {levels.map(({ at, name }) => <LevelMark key={`${at}${name}`} y={y(at)} name={name} from={8} to={SKETCH.width - 8} />)}

      <Upwards from={y(0)} to={y(height)} at={x(0) - BESIDE} text={figureText(isHeightOpen ? undefined : height)} isOpen={isHeightOpen} side="left" />
      {floor !== null && floor < 0 && <Upwards from={y(floor)} to={y(0)} at={x(0) - BESIDE} text={figureText(-floor)} side="left" />}
      {bars.length > 0 && stopsOf(bars, height, isHeightOpen).map(({ from, to, isOpen }) => (
        <Upwards key={from} from={y(from)} to={y(to)} at={x(width) + BESIDE} text={figureText(isOpen ? undefined : to - from)} isOpen={isOpen} side="right" />
      ))}
      {uprights.length > 0 && stopsOf(uprights, width, isWidthOpen).map(({ from, to, isOpen }) => (
        <Across key={from} from={x(from)} to={x(to)} at={chain} lift={KNOB + 3} text={figureText(isOpen ? undefined : to - from)} isOpen={isOpen} />
      ))}
      <Across from={x(0)} to={x(width)} at={chain + (uprights.length > 0 ? ROWS : 0)} text={figureText(isWidthOpen ? undefined : width)} isOpen={isWidthOpen} />

      {opening.mullions && !isWidthOpen && uprights.map(({ at }, i) => isFree('mullions', i) && <Knob key={i} {...knob('mullions', i)} at={[x(at), chain]} from={y(0)} />)}
      {!isHeightOpen && bars.map(({ at }, i) => isFree('transoms', i) && <Knob key={i} {...knob('transoms', i)} at={[x(width) + BESIDE, y(at)]} from={x(width)} />)}
    </svg>
  )
}

/** The pieces between the jambs and what stands between them. */
function stopsOf(marks: OpeningPicture['uprights'], size: number, isSizeOpen: boolean) {
  const all = [{ at: 0, isOpen: false }, ...[...marks].sort((a, b) => a.at - b.at), { at: size, isOpen: isSizeOpen }]
  return all.slice(1).map((next, i) => ({ from: all[i]!.at, to: next.at, isOpen: next.isOpen || all[i]!.isOpen }))
}

/** The frame, the glass and what opens. */
function Face({ picture: { width, height, frame: wide, glass, leaves, uprights, bars, isWidthOpen, isHeightOpen }, frame }: { picture: OpeningPicture; frame: Frame }) {
  const { x, y, scale } = frame
  const isVoid = glass.length === 0 && leaves.length === 0
  return (
    <>
      <rect className={`sketch-frame${isVoid ? ' is-void' : ''}${isWidthOpen || isHeightOpen ? ' is-open' : ''}`} {...rect(frame, [0, width], [0, height])} />
      {glass.map((pane) => <rect key={`${pane.left} ${pane.low}`} className="sketch-glass" {...rect(frame, [pane.left, pane.right], [pane.low, pane.high])} />)}
      {leaves.map((leaf) => {
        const { left, right, low, high, hinge } = leaf
        const [pivot, free] = hinge === 'left' ? [left, right] : [right, left]
        return (
          <g key={left}>
            <rect className="sketch-leaf" {...rect(frame, [left, right], [Math.max(0, low), high])} />
            {hinge && <path className="sketch-swing" d={`M${x(free)} ${y(Math.max(0, low))}L${x(pivot)} ${y((low + high) / 2)}L${x(free)} ${y(high)}`} />}
          </g>
        )
      })}
      {uprights.map(({ at, isOpen }, i) => isOpen && <Waiting key={`upright-${i}`} at={[x(at), y(height / 2)]} path={`M${x(at)} ${y(0)}V${y(height)}`} wide={wide * scale} />)}
      {bars.map(({ at, isOpen }, i) => isOpen && <Waiting key={`bar-${i}`} at={[x(width / 2), y(at)]} path={`M${x(0)} ${y(at)}H${x(width)}`} wide={wide * scale} />)}
    </>
  )
}

/** Something whose place waits for a figure. */
const Waiting = ({ at: [x, y], path, wide }: { at: readonly [number, number]; path: string; wide: number }) => (
  <g className="sketch-waiting">
    <path d={path} style={{ strokeWidth: Math.max(2, wide) }} />
    <circle cx={x} cy={y} r="10" />
    <text x={x} y={y + 4.5}>?</text>
  </g>
)

interface KnobProps extends Pick<Pulled, 'field' | 'index'> {
  picture: OpeningPicture
  frame: Frame
  at: readonly [number, number]
  /** The edge of the opening, from which a thin line goes to the knob. */
  from: number
  onPull(next: Pulled | null, isKept: boolean): void
}

function Knob({ picture, frame, field, index, at: [x, y], from, onPull }: KnobProps) {
  const start = useRef<{ hand: number; picture: OpeningPicture } | null>(null)
  const isUpright = field === 'mullions'
  const handOf = (event: React.PointerEvent<SVGElement>) => (isUpright ? event.clientX : -event.clientY)
  const moved = (event: React.PointerEvent<SVGElement>): Pulled | null => {
    if (!start.current) return null
    const perPixel = SKETCH.width / event.currentTarget.ownerSVGElement!.getBoundingClientRect().width
    return pulledTo(start.current.picture, { field, index }, ((handOf(event) - start.current.hand) * perPixel) / frame.scale)
  }
  return (
    <g className={`knob is-${isUpright ? 'across' : 'up'}`} aria-hidden="true">
      <path d={isUpright ? `M${x} ${from}V${y}` : `M${from} ${y}H${x}`} />
      <circle cx={x} cy={y} r={KNOB} />
      <rect
        x={x - TOUCH / 2} y={y - TOUCH / 2} width={TOUCH} height={TOUCH}
        onPointerDown={(event) => {
          if (event.button !== 0) return
          event.currentTarget.setPointerCapture(event.pointerId)
          start.current = { hand: handOf(event), picture }
        }}
        onPointerMove={(event) => { if (start.current) onPull(moved(event), false) }}
        onPointerUp={(event) => {
          const next = moved(event)
          const isMoved = start.current !== null && handOf(event) !== start.current.hand
          start.current = null
          onPull(isMoved ? next : null, true)
        }}
        onPointerCancel={() => { start.current = null; onPull(null, false) }}
      />
    </g>
  )
}
