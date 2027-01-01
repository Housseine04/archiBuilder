import type { Project } from '../../core/types'
import { planLines, PlanShape, storeyToShow } from './plan-picture'

interface DialProps {
  label: string
  /** In degrees from the right of the plan, anticlockwise. Null while it is unknown. */
  value: number | null
  onChange(degrees: number): void
  /** Told when the hand lets go, after the last `onChange`. */
  onDone?: () => void
  /** The north is shown as an arrow that leaves the plan, a direction of sight as one that enters it. */
  look: 'north' | 'sight'
  /** Drawn in the middle, so that one turns the arrow around the building. */
  project?: Project | undefined
}

const RAD = Math.PI / 180
/** In the units of the picture, which is 200 wide. */
const [RADIUS, INNER] = [84, 58]
const whole = (degrees: number) => ((Math.round(degrees) % 360) + 360) % 360

/** A direction to turn with the Pencil, a finger, or the arrows of the keyboard. */
export function Dial({ label, value, onChange, onDone, look, project }: DialProps) {
  const storey = project && storeyToShow(project)
  const plan = storey ? planLines(project, storey) : null
  // One looks from where the arrow starts.
  const side = value === null ? null : (look === 'north' ? value : value + 180) * RAD

  function follow(event: React.PointerEvent<SVGSVGElement>) {
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect()
    const [x, y] = [event.clientX - left - width / 2, top + height / 2 - event.clientY]
    if (Math.hypot(x, y) < width * 0.04) return
    const degrees = whole(Math.atan2(y, x) / RAD + (look === 'north' ? 0 : 180))
    if (degrees !== value) onChange(degrees)
  }

  const turns: Record<string, number> = { ArrowLeft: 1, ArrowUp: 1, ArrowRight: -1, ArrowDown: -1 }
  return (
    <svg
      className="dial" viewBox="-100 -100 200 200" role="slider" tabIndex={0} aria-label={label} aria-valuemin={0} aria-valuemax={359} aria-valuenow={value ?? 0} aria-valuetext={value === null ? 'inconnu' : `${value}°`}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        follow(event)
      }}
      onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) follow(event) }}
      onPointerUp={onDone}
      onBlur={onDone}
      onKeyUp={(event) => { if (turns[event.key]) onDone?.() }}
      onKeyDown={(event) => {
        const by = turns[event.key]
        if (!by) return
        event.preventDefault()
        onChange(whole((value ?? 90) + by))
      }}
    >
      <circle className="dial-ring" r={RADIUS} />
      {[0, 90, 180, 270].map((degrees) => <path key={degrees} className="dial-ring" d={`M${RADIUS - 5} 0h10`} transform={`rotate(${degrees})`} />)}
      {plan
        ? <svg className="plan-picture" x={-INNER * 0.72} y={-INNER * 0.72} width={INNER * 1.44} height={INNER * 1.44} viewBox={`${plan.left} ${plan.top} ${plan.width} ${plan.height}`}><PlanShape plan={plan} /></svg>
        : <rect className="dial-ring" x={-26} y={-18} width={52} height={36} />}
      {side !== null && (
        <g transform={`rotate(${-side / RAD})`}>
          {look === 'north'
            ? <path className="dial-arrow" d={`M${INNER} 0H${RADIUS}M${RADIUS + 14} 0L${RADIUS - 6} -9V9Z`} />
            : <path className="dial-arrow" d={`M${RADIUS + 12} 0H${INNER + 10}M${INNER} 0l16 -9v18Z`} />}
        </g>
      )}
      {side !== null && look === 'north' && <text className="dial-letter" x={Math.cos(side) * 44} y={-Math.sin(side) * 44} dy="6">N</text>}
    </svg>
  )
}
