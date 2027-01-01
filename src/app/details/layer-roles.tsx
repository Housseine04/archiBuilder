import { useId } from 'react'
import type { Assembly, Layer, LayerRole } from '../../core/types'
import { resolve } from '../../core/values'
import { useRefusal } from '../parts/refusal'
import type { Detail } from './detail'
import { figureText, Material } from './marks'

const ROLES: ReadonlyArray<{ role: Exclude<LayerRole, 'unknown'>; name: string }> = [
  { role: 'structure', name: 'Structure' }, { role: 'insulation', name: 'Isolant' }, { role: 'cavity', name: "Lame d'air" }, { role: 'finish', name: 'Finition' },
]

/** The layers of a composition that were seen, and that nobody has explained yet: what each one is for. */
export function LayerRoles({ project, run, assembly }: Pick<Detail, 'project' | 'run'> & { assembly: Assembly }) {
  const waiting = assembly.layers.flatMap((layer, i) => (layer.role === 'unknown' ? [{ layer, i }] : []))
  return waiting.map(({ layer, i }) => (
    <RoleField
      key={i} layer={layer} thickness={resolve(project, layer.thickness)}
      onChoose={(role, name) => run(`${layer.name} : ${name.toLowerCase()}`, [{ do: 'set', in: 'assemblies', id: assembly.id, field: ['layers', i, 'role'], to: role }])}
    />
  ))
}

function RoleField({ layer: { name }, thickness, onChoose }: { layer: Layer; thickness: number | undefined; onChoose(role: LayerRole, name: string): string | null }) {
  const title = useId()
  const { tell, refusal } = useRefusal()
  return (
    <section className="layer-role">
      <p className="incomplete" id={title}>À quoi sert la couche « {name} »{thickness !== undefined && `, de ${figureText(thickness)} m`} ?</p>
      <div className="role-tiles" role="group" aria-labelledby={title}>
        {ROLES.map((one) => (
          <button key={one.role} type="button" onClick={() => tell(onChoose(one.role, one.name))}>
            <svg viewBox="0 0 48 30" aria-hidden="true"><Material role={one.role} x={15} y={1} width={18} height={28} /></svg>
            <span>{one.name}</span>
          </button>
        ))}
      </div>
      {refusal}
    </section>
  )
}
