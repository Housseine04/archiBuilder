import { distanceTo } from '../../core/geometry'
import type { Project, Railing, Stair } from '../../core/types'
import { find, resolve } from '../../core/values'
import { runsOf } from '../../shapes/following'
import { common, setAll } from '../panels/common'
import { SelectField } from '../parts/select-field'
import { useRefusal } from '../parts/refusal'
import type { Detail } from './detail'
import { figureText } from './marks'
import { frameOf, SKETCH } from './sketch'
import './details.css'

/** Asked only in a project that has a stair: which one a railing goes up with. */
export function RailingStair({ project, elements: railings, run }: Detail<Railing>) {
  const { tell, refusal } = useRefusal()
  const stairs = nearestStairs(project, railings[0])
  const followed = common(railings, ({ stair }) => stair ?? null)
  if (stairs.length === 0) return null
  return (
    <section>
      <SelectField
        label="Suit un escalier" value={followed?.value ?? null} isMixed={!followed} options={stairs.map((stair) => ({ value: stair.id, name: nameOf(project, stair) }))}
        none={{ name: 'Aucun', onChoose: () => tell(run('Garde-corps sans escalier', setAll('elements', railings, ['stair'], null))) }}
        onChange={(id) => tell(run("Garde-corps le long de l'escalier", setAll('elements', railings, ['stair'], id)))}
      />
      {refusal}
      {followed?.value && railings.length === 1 && <FollowingPicture project={project} railing={railings[0]} />}
      {followed?.value && <p className="note is-quiet">Sa hauteur est comptée depuis le nez des marches.</p>}
    </section>
  )
}

/** Those that pass closest to the railing first. */
export function nearestStairs(project: Project, { path, storey }: Railing): Stair[] {
  const away = (stair: Stair) => Math.min(...path.points.map((point) => distanceTo(stair.path, point)))
  return Object.values(project.elements).filter((element): element is Stair => element.type === 'stair')
    .map((stair) => ({ stair, order: [stair.storey === storey ? 0 : 1, away(stair)] as const }))
    .sort((a, b) => a.order[0] - b.order[0] || a.order[1] - b.order[1]).map(({ stair }) => stair)
}

const nameOf = (project: Project, { name, storey }: Stair) => [name || 'Escalier', find(project.storeys, storey)?.name].filter(Boolean).join(' · ')

const HEIGHT = 130

/** The railing unrolled, over what it stands on. */
function FollowingPicture({ project, railing }: { project: Project; railing: Railing }) {
  const runs = runsOf(project, railing)
  const height = resolve(project, railing.height)
  if (!runs || runs.length === 0 || height === undefined) return <p className="incomplete">Il suivra cet escalier quand ses valeurs et sa hauteur seront données.</p>
  const knots = runs.flat()
  const [low, high] = [Math.min(...knots.map(({ foot }) => foot)), Math.max(...knots.map(({ nose }) => nose)) + height]
  const { x, y } = frameOf({ left: 0, right: Math.max(...knots.map(({ at }) => at)), low, high }, { width: SKETCH.width, height: HEIGHT, side: SKETCH.side, above: 10, below: 14 })
  const line = (run: typeof knots, of: (knot: (typeof knots)[number]) => number) => `M${run.map((knot) => `${x(knot.at)} ${y(of(knot))}`).join('L')}`
  const first = knots[0]!
  const isLevel = knots.every(({ nose }) => nose === first.nose)
  return (
    <>
      <svg className="sketch" viewBox={`0 0 ${SKETCH.width} ${HEIGHT}`} role="img" aria-label="Le garde-corps déroulé, vu de côté">
        {runs.map((run, i) => (
          <g key={i}>
            <path className="sketch-tread" d={line(run, ({ foot }) => foot)} />
            <path className="sketch-rail" d={line(run, ({ nose }) => nose + height)} />
            {[run[0]!, run.at(-1)!].map(({ at, foot, nose }) => <path key={at} className="sketch-post" d={`M${x(at)} ${y(foot)}V${y(nose + height)}`} />)}
          </g>
        ))}
        <text className="sketch-side is-before" x={x(first.at) - 8} y={(y(first.nose) + y(first.nose + height)) / 2 + 4}>{figureText(height)}</text>
      </svg>
      {isLevel && <p className="incomplete">Il ne passe pas sur les marches de cet escalier : il reste horizontal.</p>}
    </>
  )
}
