import type { Project, Wall } from '../../core/types'
import { resolve } from '../../core/values'
import { Across, figureText, Material, rect, Upwards } from './marks'
import { frameOf, SKETCH } from './sketch'
import { wallTop } from './wall-top'

const HEIGHT = 250

/** The top of a wall in section: what covers it, and its part that is made of something else. Outdoors is on the left. */
export function WallTopPicture({ project, wall }: { project: Project; wall: Wall }) {
  const top = wallTop(project, wall)
  const { lower, upper, cap, over, thickness, upperHeight } = top
  const [left, right] = [Math.min(0, cap?.left ?? 0), Math.max(thickness, cap?.right ?? thickness)]
  const frame = frameOf({ left, right, low: lower.low, high: 0 }, { width: SKETCH.width, height: HEIGHT, side: 62, above: 34, below: 28 })
  const { x, y } = frame
  const body = upper?.bands ?? lower.bands
  const [face, back] = [body[0]?.from ?? 0, body.at(-1)?.to ?? thickness]
  const capThickness = wall.cap && resolve(project, wall.cap.thickness)
  const overs = cap && over ? [{ from: cap.left, to: face, value: over.front }, { from: back, to: cap.right, value: over.back }].filter(({ value }) => value !== 0) : []
  return (
    <svg className="sketch" viewBox={`0 0 ${SKETCH.width} ${HEIGHT}`} role="img" aria-label="Le haut du mur en coupe">
      {[lower, ...(upper ? [upper] : [])].map(({ bands, low, high }, part) => bands.map(({ role, from, to, isOpen }, i) =>
        <Material key={`${part} ${i}`} role={role} isOpen={isOpen} {...rect(frame, [from, to], [low, high])} />))}
      <path className="sketch-break" d={`M${x(0) - 8} ${y(lower.low)}H${x(thickness) + 8}`} />
      {upper?.isShortened && <path className="sketch-cut" d={cutAcross(x(face) - 8, x(back) + 8, y((upper.low + upper.high) / 2))} />}
      {cap && <rect className={`sketch-ledge${cap.isOpen ? ' is-open' : ''}`} {...rect(frame, [cap.left, cap.right], [cap.low, cap.high])} />}
      {overs.map(({ from, to, value }) => <Overhang key={from} from={x(from)} to={x(to)} at={y(0) - 10} value={value} />)}
      {cap && <Upwards from={y(cap.low)} to={y(0)} at={x(right) + 14} text={figureText(capThickness)} isOpen={capThickness === undefined} side="right" />}
      {upper && <Upwards from={y(upper.low)} to={y(0)} at={x(left) - 14} text={figureText(upperHeight)} isOpen={upper.isOpen} side="left" />}
      {(wall.external ? ['Extérieur', 'Intérieur'] : ['Face droite', 'Face gauche']).map((name, i) => (
        <text key={name} className={`sketch-side is-${i === 0 ? 'after' : 'before'}`} x={i === 0 ? 4 : SKETCH.width - 4} y={HEIGHT - 8}>{name}</text>
      ))}
    </svg>
  )
}

/** What a cap goes past a face. Its figure stands over it, also where it is small. */
function Overhang({ from, to, at, value }: { from: number; to: number; at: number; value: number | undefined }) {
  return (
    <>
      <Across from={from} to={to} at={at} text="" isOpen={value === undefined} />
      <text className={`sketch-figure${value === undefined ? ' is-open' : ''}`} x={(from + to) / 2} y={at - 8}>{figureText(value)}</text>
    </>
  )
}

/** The sign of a part that is left out of a drawing. */
const cutAcross = (from: number, to: number, y: number) => {
  const middle = (from + to) / 2
  return `M${from} ${y}H${middle - 9}l6-8 6 16 6-8H${to}`
}
