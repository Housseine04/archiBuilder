import { metres } from '../../core/french'
import type { Assembly } from '../../core/types'
import { find, resolve } from '../../core/values'
import { given } from '../../edit/change'
import { totalOf } from '../panels/assembly-commands'
import { NumberField } from '../parts/number-field'
import { useRefusal } from '../parts/refusal'
import { SelectField } from '../parts/select-field'
import { counted, followers, isShared } from '../sharing'
import { UNKNOWN, withAt } from './changes'
import { useRoof } from './work'

/** What the roof is made of, from its top down to its underside. `onOpen` shows the composition itself, where layers are added and moved. */
export function LayerFields({ onOpen }: { onOpen?: ((assembly: string) => void) | undefined }) {
  const { project, roof, change } = useRoof()
  const { tell, refusal } = useRefusal()
  const assembly = find(project.assemblies, roof.assembly)
  const others = followers(project, 'assemblies', roof.assembly).length
  return (
    <>
      <SelectField
        label="Composition" value={roof.assembly} options={Object.values(project.assemblies).map(({ id, name }) => ({ value: id, name }))}
        onChange={(id) => tell(change(`Composition : ${find(project.assemblies, id)!.name}`, withAt(roof, ['assembly'], id)))}
      />
      {refusal}
      {others > 1 && <p className="note is-quiet">Suivie par {counted(others)} : une épaisseur changée ici change partout.</p>}
      {assembly?.layers.map((_, i) => <Thickness key={`${assembly.id} ${i}`} assembly={assembly} index={i} />)}
      {onOpen && <button type="button" className="link" onClick={() => onOpen(roof.assembly)}>Ajouter, retirer ou déplacer des couches</button>}
    </>
  )
}

function Thickness({ assembly, index }: { assembly: Assembly; index: number }) {
  const { project, run } = useRoof()
  const { name, thickness } = assembly.layers[index]!
  const value = resolve(project, thickness) ?? null
  const global = isShared(thickness) ? find(project.globals, thickness.global) : undefined
  const give = (to: ReturnType<typeof given> | typeof UNKNOWN, text: string) => run(`${name} : ${text}`, [global
    ? { do: 'set', in: 'globals', id: global.id, field: ['value'], to }
    : { do: 'set', in: 'assemblies', id: assembly.id, field: ['layers', index, 'thickness'], to }])
  return (
    <NumberField
      label={name} value={value} unit="m" isPlain={value === null} note={global?.name}
      onChange={(next) => give(given(next), metres(next))} onClear={() => give(UNKNOWN, 'épaisseur inconnue')}
    />
  )
}

/** Its name and its whole thickness. */
export function LayerSummary() {
  const { project, roof } = useRoof()
  const assembly = find(project.assemblies, roof.assembly)
  const total = assembly ? totalOf(project, assembly) : null
  return assembly ? <>{assembly.name}, {total === null ? '?' : metres(total)}</> : null
}
