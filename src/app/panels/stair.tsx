import { metres } from '../../core/french'
import type { Stair } from '../../core/types'
import { heightOf, resolve } from '../../core/values'
import { useDesk } from '../context'
import { Choice } from '../parts/choice'
import { useRefusal } from '../parts/refusal'
import { common, setAll, type Some } from './common'
import { useRun } from './run'

const CORNERS = [{ value: 'steps', name: 'Marches tournantes' }, { value: 'landing', name: 'Palier' }] as const

export function StairFields({ stairs }: { stairs: Some<Stair> }) {
  const project = useDesk((state) => state.project)
  const run = useRun()
  const { tell, refusal } = useRefusal()
  const corners = common(stairs, (stair) => stair.corners ?? 'steps')?.value ?? null
  const rise = common(stairs, (stair) => {
    const [from, to, risers] = [heightOf(project, stair.from), heightOf(project, stair.to), resolve(project, stair.risers)]
    return from === undefined || to === undefined || risers === undefined ? null : (to - from) / risers
  })?.value
  const turns = stairs.some(({ path }) => path.points.length > 2)
  return (
    <section>
      {rise !== undefined && rise !== null && <p className="note is-quiet">Chaque marche monte de {metres(rise)}.</p>}
      {turns && (
        <>
          <h4>Dans les angles</h4>
          <Choice label="Dans les angles" options={CORNERS} value={corners} onChange={(next) => tell(run('Angles de l’escalier', setAll('elements', stairs, ['corners'], next)))} />
        </>
      )}
      {refusal}
    </section>
  )
}
