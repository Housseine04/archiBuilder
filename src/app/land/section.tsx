import type { Point } from '../../core/types'
import { ringsOf } from '../../draw/region'
import type { Polygon } from '../../plan/polygon'
import { levelText } from '../number'
import { SECTION } from './constants'
import type { Profile } from './profile'

/** The ground against the building, small and to scale, so that one sees what a height means. */
export function LandSection({ profile }: { profile: Profile }) {
  const { from, to, low, high, building, land, ends: [left, right] } = profile
  const scale = Math.min(SECTION.width / (to - from), SECTION.high / (high - low))
  const height = Math.round((high - low) * scale + SECTION.head)
  const aside = (SECTION.width - (to - from) * scale) / 2
  const at = ([u, v]: Point): Point => [Math.round((aside + (u - from) * scale) * 10) / 10, Math.round((SECTION.head + (high - v) * scale) * 10) / 10]
  const through = (points: readonly Point[]) => points.map((point, i) => `${i === 0 ? 'M' : 'L'}${at(point).join(' ')}`).join('')
  const shape = (polygon: Polygon) => ringsOf(polygon).map((ring) => `${through(ring)}Z`).join('')
  const [, zero] = at([0, 0])
  const isLevel = left !== null && right !== null && Math.abs(left - right) < 0.005

  return (
    <svg className="land-section" viewBox={`0 0 ${SECTION.width} ${height}`} role="img" aria-label={described(left, right)}>
      {land?.earth.map((polygon, i) => <path key={i} className="is-earth" d={shape(polygon)} />)}
      {land?.before.map((points, i) => <path key={i} className="is-before" d={through(points)} />)}
      <path className="is-zero" d={`M0 ${zero}H${SECTION.width}`} />
      {building.map(({ from: start, to: end, low: bottom, high: top }, i) => <path key={i} className="is-cut" d={shape({ outer: [[start, bottom], [end, bottom], [end, top], [start, top]], holes: [] })} />)}
      {land?.walls.map((polygon, i) => <path key={i} className="is-wall" d={shape(polygon)} />)}
      {land?.top.map(({ kind, points }, i) => <path key={i} className={`is-ground${kind === 'extended' ? ' is-extended' : ''}`} d={through(points)} />)}
      <text className="is-zero-name" x={6} y={zero - 5}>±0,00</text>
      {left !== null && !isLevel && <Height at={[20, at([from, left])[1]]} text={levelText(left)} />}
      {right !== null && <Height at={[SECTION.width - 24, at([to, right])[1]]} text={levelText(right)} />}
      {!land && <Unknown x={SECTION.width - 26} zero={zero} />}
    </svg>
  )
}

/** A level, as on the sections: a triangle that stands on the ground, and the height in the earth. */
const Height = ({ at: [x, y], text }: { at: Point; text: string }) => (
  <g className="is-height">
    <path d={`M${x} ${y - 1}l-4.5 -7.5h9z`} />
    <text x={x} y={y + 15}>{text}</text>
  </g>
)

/** Nobody said how high the ground is: it may be over level 0,00 or under it. */
const Unknown = ({ x, zero }: { x: number; zero: number }) => (
  <g className="is-unknown">
    <path d={`M${x} ${zero - 20}V${zero + 20}M${x - 4} ${zero - 14}l4 -6 4 6M${x - 4} ${zero + 14}l4 6 4 -6`} />
    <text x={x - 12} y={zero + 17}>Sol ?</text>
  </g>
)

function described(left: number | null, right: number | null): string {
  if (left === null && right === null) return 'Coupe du bâtiment. La hauteur du sol est inconnue.'
  if (left === null || right === null || Math.abs(left - right) < 0.005) return `Coupe du bâtiment. Le sol est à ${levelText((left ?? right)!)}.`
  return `Coupe du bâtiment. Le sol est à ${levelText(left)} à gauche et à ${levelText(right)} à droite.`
}
