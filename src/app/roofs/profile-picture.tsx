import type { Point } from '../../core/types'
import { written } from '../number'
import { Measure } from './measure'
import { PROFILE, profileOf, reachOf, type Measure as Measured } from './profile'
import { NAMES } from './side-names'
import { slopeText, useSlopeUnit } from './slope-unit'
import { useRoof } from './work'

/** Display sizes, in the units of the picture. */
const [WALL, ANGLE] = [14, 34]
const path = (points: readonly Point[]) => `M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}`

/** What the values of a side measure, drawn on a cut through the roof. */
export function ProfilePicture({ side }: { side: number }) {
  const { project, roof, now } = useRoof()
  const unit = useSlopeUnit()
  const { line, start, wall: [x, y], measures } = profileOf(project, roof, side, reachOf(roof, side, now.is === 'built' ? now.made.surfaces[0]! : []))
  const foot = PROFILE.height - 4
  const isWaiting = measures.some(({ value }) => value === null)
  const text = (value: number | null, isAngle: boolean) => (value === null ? null : isAngle ? slopeText(value, unit) : written(value, 'm'))
  const one = (measure: Measured) => {
    const { name, value, from, to } = measure
    switch (name) {
      case 'slope': case 'upper': return <Angle key={name} from={from} to={to} text={text(value, true)} name={NAMES[name]} />
      case 'overhang': return <Measure key={name} from={[from[0], foot - 16]} to={[to[0], foot - 16]} text={text(value, false)} name={NAMES[name]} side="right" />
      default: return <Measure key={name} from={[from[0] + (name === 'gable' ? WALL + 10 : 0), from[1]]} to={[to[0] + (name === 'gable' ? WALL + 10 : 0), to[1]]} text={text(value, false)} name={NAMES[name]} side="right" />
    }
  }
  return (
    <svg className="roof-profile" viewBox={`0 0 ${PROFILE.width} ${PROFILE.height}`} aria-hidden="true">
      <path className="roof-profile-wall" d={`M${x} ${foot}V${start[1]}H${x + WALL}V${foot}`} />
      <path className="roof-profile-level" d={`M${x} ${y}H${PROFILE.width - 8}`} />
      <path className={`roof-profile-line${isWaiting ? ' is-waiting' : ''}`} d={path(line)} />
      {measures.map(one)}
    </svg>
  )
}

/** The angle of a slope, over the level line. */
function Angle({ from: [x, y], to, text, name }: { from: Point; to: Point; text: string | null; name: string }) {
  const { asked } = useRoof()
  const turn = Math.atan2(y - to[1], to[0] - x)
  return (
    <g className={`roof-measure${text === null ? ' is-waiting' : ''}${asked === name ? ' is-asked' : ''}`}>
      <path d={`M${x} ${y}h${ANGLE + 8}M${x + ANGLE} ${y}A${ANGLE} ${ANGLE} 0 0 0 ${x + ANGLE * Math.cos(turn)} ${y - ANGLE * Math.sin(turn)}`} />
      <text x={x + ANGLE + 8} y={y - 5} textAnchor="start">{text ?? '?'}</text>
    </g>
  )
}
