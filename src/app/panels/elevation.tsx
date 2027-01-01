import { useEffect, useState } from 'react'
import { quoted } from '../../core/french'
import type { Id } from '../../core/types'
import { find } from '../../core/values'
import { useDesk } from '../context'
import { Dial } from '../parts/dial'
import { NumberField } from '../parts/number-field'
import { TextField } from '../parts/text-field'
import type { Page } from './pages'
import { RemoveLink } from './removal'
import { useRun } from './run'
import { turnElevation, whole } from './view-commands'

export const elevationPage = (id: Id): Page => ({ title: (now) => now.elevations[id]?.name ?? null, view: <ElevationFields id={id} /> })

/** A façade: its name, and the side from which one looks at the building. */
export function ElevationFields({ id }: { id: Id }) {
  const project = useDesk((state) => state.project)
  const run = useRun()
  const elevation = find(project.elevations, id)
  /** While the arrow is turned. Only the place where it is left is a change. */
  const [turned, setTurned] = useState<number | null>(null)
  const towards = elevation?.towards
  useEffect(() => setTurned(null), [towards])
  if (!elevation) return null
  const { name } = elevation
  const give = (next: number) => run(`${name} tournée`, turnElevation(elevation, next))
  return (
    <>
      <TextField label="Nom" value={name} onChange={(text) => run(`Façade ${quoted(text)}`, [{ do: 'set', in: 'elevations', id, field: ['name'], to: text }])} />
      <div className="sight"><Dial label="Direction du regard" look="sight" value={turned ?? whole(elevation.towards)} project={project} onChange={setTurned} onDone={() => { if (turned !== null) give(turned) }} /></div>
      <p className="note is-quiet">Tournez la flèche autour du bâtiment : elle part de l'endroit d'où l'on regarde.</p>
      <NumberField label="Angle du regard" note="90° : vers le haut du plan" value={turned ?? elevation.towards} unit="deg" onChange={give} />
      <RemoveLink from="elevations" id={id} name={name} />
    </>
  )
}
