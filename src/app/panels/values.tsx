import { useState } from 'react'
import { metres } from '../../core/french'
import type { Assembly } from '../../core/types'
import { known, resolve } from '../../core/values'
import { useDesk, useWorkshop } from '../context'
import { written } from '../number'
import { NumberField } from '../parts/number-field'
import { GlobalField, LevelField } from '../parts/param-field'
import { counted, followers, given, isShared } from '../sharing'

/** The values that the whole building follows. */
export function ValuesPanel() {
  const { globals, levels, assemblies } = useDesk((state) => state.project)
  // The highest first, as when the panel was opened: a row never leaves the finger that changes it.
  const [rank] = useState(() => new Map(Object.values(levels).map(({ id, elevation }) => [id, known(elevation) ?? Infinity])))
  const sorted = Object.values(levels).sort((a, b) => (rank.get(b.id) ?? 0) - (rank.get(a.id) ?? 0))
  return (
    <>
      <h3>Niveaux</h3>
      {sorted.map(({ id }) => <LevelField key={id} id={id} />)}
      <h3>Valeurs partagées</h3>
      {Object.values(globals).map(({ id }) => <GlobalField key={id} id={id} />)}
      <h3>Compositions</h3>
      {Object.values(assemblies).map((assembly) => <Composition key={assembly.id} assembly={assembly} />)}
    </>
  )
}

/** The layers of a wall, a floor or a roof. Folded, it says how thick it is. */
export function Composition({ assembly, isOpen = false }: { assembly: Assembly; isOpen?: boolean }) {
  const { desk } = useWorkshop()
  const project = useDesk((state) => state.project)
  const { id, name, layers } = assembly
  const total = layers.reduce<number | undefined>((sum, { thickness }) => {
    const value = resolve(project, thickness)
    return sum === undefined || value === undefined ? undefined : sum + value
  }, 0)
  const count = followers(project, 'assemblies', id).length
  return (
    <details className="fold" open={isOpen}>
      <summary><span>{name}<small>{counted(count)}</small></span><span className="figure">{total === undefined ? '?' : metres(total)}</span></summary>
      {layers.map((layer, i) => (isShared(layer.thickness)
        ? <GlobalField key={i} id={layer.thickness.global} label={layer.name} />
        : (
          <NumberField
            key={i} label={layer.name} value={known(layer.thickness) ?? null} unit="m"
            onChange={(value) => desk.run(`${name}, ${layer.name} : ${written(value, 'm')}`, [{ do: 'set', in: 'assemblies', id, field: ['layers', i, 'thickness'], to: given(value) }])}
          />
        )))}
    </details>
  )
}
