import { squareMetres } from '../../core/french'
import type { Command, Id, Point, Project } from '../../core/types'
import { known } from '../../core/values'
import { given } from '../../edit/change'
import type { RoomShape } from '../../plan'
import { written } from '../number'
import { NumberField } from '../parts/number-field'
import { useRefusal } from '../parts/refusal'
import { ATTIC, atticOf, roomsUnder } from './headroom'

interface HeadroomProps {
  project: Project
  rooms: ReadonlyMap<Id, RoomShape>
  /** Gives the reason in French when the change is refused, or null. */
  run(label: string, commands: Command[]): string | null
}

/** The identifier of its question in the core. */
const QUESTION = 'setting:headroom'
const line = (points: readonly Point[]) => `M${points.map((point) => point.map((value) => value.toFixed(1)).join(' ')).join('L')}`
const ring = (points: readonly Point[]) => `${line(points)}Z`

/** From which height the area of a room under a slope counts. Nothing is shown while no room needs it. */
export function HeadroomFields({ project, rooms, run }: HeadroomProps) {
  const { tell, refusal } = useRefusal()
  const under = roomsUnder(project, rooms)
  if (under.length === 0) return null
  const value = known(project.settings.headroom) ?? null
  const isLater = `later:${QUESTION}` in project.settled
  const { roof, counted, low, limit } = atticOf(project)
  const [lx, ly] = limit.to
  return (
    <section>
      <h3>Surface sous les pentes</h3>
      <svg className="roof-attic" viewBox={`0 0 ${ATTIC.width} ${ATTIC.height}`} aria-hidden="true">
        <path className="roof-attic-counted" d={ring(counted)} />
        <path className="roof-attic-low" d={low.map(ring).join('')} />
        <path className="roof-attic-roof" d={line(roof)} />
        <path className="roof-attic-floor" d={`M${ATTIC.left - 20} ${ATTIC.foot}H${ATTIC.right + 20}`} />
        <g className={`roof-measure${value === null ? ' is-waiting' : ' is-asked'}`}>
          <path d={`M${limit.from[0]} ${limit.from[1]}L${lx} ${ly}`} />
          <text x={lx + 7} y={(limit.from[1] + ly) / 2} dy="4.5">{value === null ? '?' : written(value, 'm')}</text>
        </g>
        <text className="roof-attic-name" x={(ATTIC.left + ATTIC.right) / 2 + 14} y={ATTIC.foot + 17} textAnchor="middle">compte</text>
      </svg>
      <NumberField
        label="Hauteur à partir de laquelle la surface compte" value={value} unit="m" isPlain={value === null} note="Pour tout le projet"
        onChange={(next) => run(`Hauteur comptée sous pente : ${written(next, 'm')} m`, [{ do: 'settings', field: ['headroom'], to: given(next) }])}
        onClear={() => run('Hauteur comptée sous pente : inconnue', [{ do: 'settings', field: ['headroom'], to: { status: 'unknown' } }])}
      />
      <ul className="roof-rooms">
        {under.map(({ id, name, counted: own, low: lost }) => (
          <li key={id}><span>{name}{own !== null && <small>{squareMetres(lost)} trop bas</small>}</span><span>{own === null ? 'surface à compléter' : squareMetres(own)}</span></li>
        ))}
      </ul>
      {value === null && !isLater && project.settings.headroom === undefined && (
        <button type="button" className="link" onClick={() => tell(run('Hauteur sous pente : plus tard', [{ do: 'answer', question: QUESTION, value: 'later' }]))}>Je ne sais pas encore</button>
      )}
      {refusal}
    </section>
  )
}
