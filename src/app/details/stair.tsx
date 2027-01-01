import { list, metres } from '../../core/french'
import type { Command, Project, Stair } from '../../core/types'
import { common, setAll } from '../panels/common'
import { Fold } from '../parts/fold'
import { useRefusal } from '../parts/refusal'
import { isOpen as isWaiting, type Detail } from './detail'
import { Extras } from './extras'
import { Figure } from './figure'
import { Across, figureText, Upwards } from './marks'
import { Removal, RemoveOne } from './removal'
import { frameOf, SKETCH } from './sketch'
import { stairProfile, type StairProfile } from './stair-profile'
import { STAIR_TILES } from './tiles'
import './details.css'

const UNKNOWN = { status: 'unknown' } as const

/** A stair seen from its side, unrolled, and the landings that break its straight flights. */
export function StairDetails(detail: Detail<Stair>) {
  const { project, elements: stairs, run } = detail
  const count = common(stairs, ({ landings = [] }) => landings.length)?.value
  const isOpen = stairs.some(({ landings = [] }) => landings.some(({ at, length }) => isWaiting(project, at) || isWaiting(project, length)))
  const { tell, refusal } = useRefusal()
  const add = (): Command[] => stairs.flatMap((stair) => setAll('elements', [stair], ['landings'], [...(stair.landings ?? []), { at: UNKNOWN, length: UNKNOWN }]))
  const remove = (index: number): Command[] => stairs.flatMap((stair) => {
    const left = (stair.landings ?? []).filter((_, i) => i !== index)
    return setAll('elements', [stair], ['landings'], left.length > 0 ? left : null)
  })
  return (
    <section>
      {stairs.length === 1 && <StairPicture project={project} stair={stairs[0]} />}
      {count === undefined ? <p className="note is-quiet">Ces escaliers n'ont pas le même nombre de paliers.</p> : count > 0 && (
        <Fold label="Paliers dans les volées" isOpen={isOpen} summary={isOpen ? 'à préciser' : count}>
          {Array.from({ length: count }, (_, i) => (
            <div key={i} className="group">
              <div className="group-name"><h4>Palier {count > 1 ? i + 1 : ''}</h4>{count > 1 && <RemoveOne label={`Enlever le palier ${i + 1}`} onRemove={() => run('Palier enlevé', remove(i))} />}</div>
              <Figure detail={detail} field={['landings', i, 'at']} label="Depuis le départ" note="Jusqu'au bord du palier, sur la ligne de foulée" rule="size" />
              <Figure detail={detail} field={['landings', i, 'length']} label="Longueur" rule="size" />
            </div>
          ))}
          <button type="button" className="link" onClick={() => tell(run('Palier ajouté', add()))}>Ajouter un palier</button>
          {refusal}
          <Removal label={count === 1 ? 'Enlever le palier' : 'Enlever tous les paliers'} onRemove={() => run('Sans palier', setAll('elements', stairs, ['landings'], null))} />
        </Fold>
      )}
      {count === 0 && <Extras extras={[{ name: 'Palier dans une volée', picture: STAIR_TILES.landing, onAdd: () => run('Palier', add()) }]} />}
    </section>
  )
}

/** The tallest that a stair is drawn, and what stands over and under it. */
const [MOST, OVER, UNDER] = [120, 16, 36]

function StairPicture({ project, stair }: { project: Project; stair: Stair }) {
  const profile = stairProfile(project, stair)
  const { length, rise, isRiseOpen, steps, flights, going, landings, reason } = profile
  const tall = Math.min(MOST, ((SKETCH.width - 2 * SKETCH.side) * rise) / length)
  const size = OVER + tall + UNDER
  const { x, y } = frameOf({ left: 0, right: length, low: 0, high: rise }, { width: SKETCH.width, height: size, side: SKETCH.side, above: OVER, below: UNDER })
  const line = steps && [...steps, [length, rise] as const].map(([a, b]) => `${x(a)} ${y(b)}`).join('L')
  return (
    <>
      <svg className="sketch" viewBox={`0 0 ${SKETCH.width} ${size}`} role="img" aria-label="L'escalier déroulé, vu de côté">
        {line ? <path className="sketch-steps" d={`M${line}V${y(0)}H${x(0)}Z`} /> : <path className="sketch-slope" d={`M${x(0)} ${y(0)}L${x(length)} ${y(rise)}`} />}
        {line && <path className="sketch-tread" d={`M${line}H${SKETCH.width}`} />}
        <path className="sketch-ground" d={`M0 ${y(0)}H${x(0)}`} />
        {landings.map(({ from, to, isPlaceOpen, isLengthOpen }, i) => (
          <path key={i} className={`sketch-landing${isPlaceOpen || isLengthOpen ? ' is-open' : ''}`} d={`M${x(from)} ${y(heightAt(profile, from, to))}H${x(to)}`} />
        ))}
        {flights.map(({ from, to, risers, low, high }) => (
          <text key={from} className="sketch-count is-before" x={x((from + to) / 2) - 8} y={y((low + high) / 2) - 10}>{risers}</text>
        ))}
        {chainOf(profile).map(({ from, to, isOpen }) => (
          <Across key={from} from={x(from)} to={x(to)} at={y(0) + 24} text={figureText(isOpen ? undefined : to - from)} isOpen={isOpen} />
        ))}
        <Upwards from={y(0)} to={y(rise)} at={x(0) - 14} text={figureText(isRiseOpen ? undefined : rise)} isOpen={isRiseOpen} side="left" />
      </svg>
      {reason ? <p className="incomplete">Cet escalier ne peut pas avoir ses marches : {reason}.</p>
        : flights.length > 0 && going !== null && <p className="note is-quiet">{flightsText(flights.map(({ risers }) => risers))} Giron de {metres(going)}.</p>}
    </>
  )
}

const flightsText = (risers: readonly number[]) =>
  (risers.length === 1 ? `Une volée de ${risers[0]} contremarches.` : `${risers.length} volées de ${list(risers.map(String))} contremarches.`)

/** How high a landing is: where the steps before it arrive, or on the slope while there are no steps. */
function heightAt({ flights, length, rise }: StairProfile, from: number, to: number): number {
  const before = flights.findLast((flight) => flight.to <= from + 1e-3)
  return before ? before.high : flights.length > 0 ? 0 : (rise * (from + to)) / 2 / length
}

/** The lengths along the centre line: of the flights and of the landings between them. */
function chainOf({ length, landings }: StairProfile) {
  let [at, isOpen] = [0, false]
  const pieces = landings.flatMap((landing) => {
    const before = { from: at, to: landing.from, isOpen: isOpen || landing.isPlaceOpen }
    ;[at, isOpen] = [landing.to, landing.isPlaceOpen || landing.isLengthOpen]
    return [before, { from: landing.from, to: landing.to, isOpen: landing.isLengthOpen }]
  })
  return [...pieces, { from: at, to: length, isOpen }].filter(({ from, to }) => to - from > 1e-3)
}
