import type { Point } from '../../core/types'
import { written } from '../number'
import { Measure } from './measure'
import { PROFILE, profileOf, reachOf, type Measure as Measured } from './profile'
import { NAMES } from './side-names'
import { slopeText, useSlopeUnit } from './slope-unit'
import { useRoof } from './work'

/** Display sizes, in the units of the picture. */
const [WALL, ANGLE] = [14, 34]
/** From the foot of the wall to the bottom: room for the overhang. How far beside the roof the heights stand. */
const LOW = 30
const ASIDE = { gable: 14, height: 62 }
/** A gable goes along its ridge: its picture is lower. */
const GABLE = 84
const path = (points: readonly Point[]) => `M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}`

/** What the values of a side measure, drawn on a cut through the roof. */
export function ProfilePicture({ side }: { side: number }) {
  const { project, roof, now } = useRoof()
  const unit = useSlopeUnit()
  const { line, start, wall: [x, y], measures } = profileOf(project, roof, side, reachOf(roof, side, now.is === 'built' ? now.made.surfaces[0]! : []))
  const ground = PROFILE.height - LOW
  const text = (value: number | null, isAngle: boolean) => (value === null ? null : isAngle ? slopeText(value, unit) : written(value, 'm'))
  const one = ({ name, value, from, to }: Measured) => {
    switch (name) {
      case 'slope': case 'upper': return <Angle key={name} from={from} to={to} text={text(value, true)} name={NAMES[name]} />
      // Under the wall, with the way down to it.
      case 'overhang': return (
        <g key={name}>
          <path className="roof-profile-way" d={`M${from[0]} ${line[0]![1] + 4}V${ground + 12}`} />
          <Measure from={[from[0], ground + 8]} to={[to[0], ground + 8]} text={text(value, false)} name={NAMES[name]} side="right" />
        </g>
      )
      case 'gable': return <Measure key={name} from={[from[0] - ASIDE.gable, from[1]]} to={[to[0] - ASIDE.gable, to[1]]} text={text(value, false)} name={NAMES[name]} />
      // Beside the angle of the slope.
      case 'height': {
        const at = Math.min(from[0] + ASIDE.height, PROFILE.width - ASIDE.height)
        return (
          <g key={name}>
            <path className="roof-profile-way" d={`M${to[0]} ${to[1]}H${at + 4}M${x} ${from[1]}H${at + 4}`} />
            <Measure from={[at, from[1]]} to={[at, to[1]]} text={text(value, false)} name={NAMES[name]} side="right" />
          </g>
        )
      }
    }
  }
  const top = roof.slopes[side] ? 0 : PROFILE.height - GABLE
  return (
    <svg className="roof-profile" viewBox={`0 ${top} ${PROFILE.width} ${PROFILE.height - top}`} aria-hidden="true">
      <path className="roof-profile-wall" d={`M${x} ${ground}V${start[1]}H${x + WALL}V${ground}`} />
      <path className="roof-profile-level" d={`M${x} ${y}H${PROFILE.width - 8}`} />
      {measures.map(one)}
      <path className={`roof-profile-line${measures.some(({ value }) => value === null) ? ' is-waiting' : ''}`} d={path(line)} />
      <text className="roof-profile-name" x={PROFILE.width - 8} y={y - 6} textAnchor="end">côté {side + 1}</text>
    </svg>
  )
}

/** How high the line is over a figure that stands under it. */
const CLEAR = 20

/** The angle of a slope, over the level line. */
function Angle({ from: [x, y], to, text, name }: { from: Point; to: Point; text: string | null; name: string }) {
  const { asked } = useRoof()
  const turn = Math.atan2(y - to[1], to[0] - x)
  return (
    <g className={`roof-measure${text === null ? ' is-waiting' : ''}${asked === name ? ' is-asked' : ''}`}>
      <path d={`M${x} ${y}h${ANGLE + 8}M${x + ANGLE} ${y}A${ANGLE} ${ANGLE} 0 0 0 ${x + ANGLE * Math.cos(turn)} ${y - ANGLE * Math.sin(turn)}`} />
      <text x={x + Math.max(ANGLE + 8, Math.min(CLEAR / Math.tan(turn), 3 * ANGLE))} y={y - 5} textAnchor="start">{text ?? '?'}</text>
    </g>
  )
}
