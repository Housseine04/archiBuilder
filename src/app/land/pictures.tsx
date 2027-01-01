import { flatten } from '../../core/path'
import type { Dig, DigSide, Point } from '../../core/types'
import { boxOf } from '../../plan/polygon'

/** The earth that the small cuts show, in metres: what stands in them is drawn at the same scale. */
const DEPTH = 1.2
const CUT = { width: 96, height: 56, ground: 12, scale: 30, foot: 62 }

/** An upright cut through the side of a dig: the earth on the left, the bottom on the right. */
export function HoldPicture({ hold, thickness, angle }: { hold: DigSide['hold']; thickness: number | null; angle: number | null }) {
  const { width, height, ground, scale, foot } = CUT
  const floor = ground + DEPTH * scale
  // While its slope is unknown, a bank is a line without a figure: it leans, and nobody knows by how much.
  const run = hold === 'slope' ? Math.min(foot, (DEPTH * scale) / Math.tan((((angle !== null && angle > 0 && angle < 90) ? angle : 50) * Math.PI) / 180)) : 0
  const wall = hold === 'wall' ? Math.min(foot, (thickness ?? 0.3) * scale) : 0
  const isOpen = (hold === 'slope' && angle === null) || (hold === 'wall' && thickness === null)
  const top = foot - run
  return (
    <svg viewBox={`0 0 ${width} ${height}`} aria-hidden="true" className={isOpen ? 'is-open' : ''}>
      <path className="is-earth" d={`M0 ${ground}H${top}L${foot} ${floor}H${width}V${height}H0z`} />
      <path className="is-ground" d={`M0 ${ground}H${top - wall}M${foot} ${floor}H${width}`} />
      {hold === 'wall' ? <path className="is-wall" d={`M${foot - wall} ${ground - 3}H${foot}V${floor}H${foot - wall}z`} /> : <path className="is-ground is-side" d={`M${top} ${ground}L${foot} ${floor}`} />}
    </svg>
  )
}

const PLAN = { width: 340, height: 150, edge: 26, touch: 44 }

/** A yard seen from above. A side is chosen by touching it. */
export function WellPicture({ well, chosen, onChoose }: { well: Extract<Dig, { kind: 'well' }>; chosen: number | null; onChoose(side: number): void }) {
  const { points, bulges = {} } = well.outline
  const { minX, minY, maxX, maxY } = boxOf(flatten(well.outline, true))
  const scale = Math.min((PLAN.width - 2 * PLAN.edge) / (maxX - minX), (PLAN.height - 2 * PLAN.edge) / (maxY - minY))
  const at = ([x, y]: Point): Point => [PLAN.width / 2 + (x - (minX + maxX) / 2) * scale, PLAN.height / 2 - (y - (minY + maxY) / 2) * scale]
  const lineOf = (i: number) => flatten({ points: [points[i]!, points[(i + 1) % points.length]!], ...(bulges[i] && { bulges: { 0: bulges[i]! } }) }, false)
    .map((point, k) => `${k === 0 ? 'M' : 'L'}${at(point).map((value) => value.toFixed(1)).join(' ')}`).join('')
  return (
    <svg className="land-well" viewBox={`0 0 ${PLAN.width} ${PLAN.height}`} role="group" aria-label="Côtés de la cour">
      <path className="is-bottom" d={`${flatten(well.outline, true).map((point, k) => `${k === 0 ? 'M' : 'L'}${at(point).join(' ')}`).join('')}Z`} />
      {well.sides.map(({ hold }, i) => (
        <g
          key={i} role="button" tabIndex={0} aria-pressed={i === chosen} aria-label={`Côté ${i + 1}`}
          onClick={() => onChoose(i)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onChoose(i) } }}
        >
          <path className="is-touch" d={lineOf(i)} strokeWidth={PLAN.touch} />
          <path className={`is-${hold}`} d={lineOf(i)} />
        </g>
      ))}
    </svg>
  )
}
