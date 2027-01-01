import { useState } from 'react'
import { quoted } from '../../core/french'
import type { GlobalValue, Id } from '../../core/types'
import { find } from '../../core/values'
import { useDesk } from '../context'
import { typeset } from '../number'
import { AddDialog } from '../parts/add-dialog'
import { Choice } from '../parts/choice'
import { NumberField } from '../parts/number-field'
import { TextField } from '../parts/text-field'
import { Sources } from '../sheets/sources'
import { GlobalField } from './param-field'
import { RemoveLink } from './removal'
import { useRun } from './run'
import { addGlobal, newId, usedText, valueOf } from './value-commands'

const UNITS = [{ value: 'm', name: 'Longueur' }, { value: 'deg', name: 'Angle' }, { value: 'count', name: 'Nombre' }] as const

export function GlobalPage({ id }: { id: Id }) {
  const project = useDesk((state) => state.project)
  const run = useRun()
  const global = find(project.globals, id)
  if (!global) return null
  const used = usedText(project, 'globals', id)
  return (
    <>
      <TextField label="Nom" value={global.name} onChange={(text) => run(`Valeur partagée ${text}`, [{ do: 'set', in: 'globals', id, field: ['name'], to: text }])} />
      <GlobalField id={id} label="Valeur" isQuiet />
      <p className="note is-quiet">{used ? `La suivent : ${typeset(used)}.` : "Rien ne la suit encore. Touchez le nom d'une valeur dans un élément ou une composition pour qu'elle la suive."}</p>
      <Sources places={[{ in: 'globals', id }]} />
      <RemoveLink from="globals" id={id} name={global.name} />
    </>
  )
}

export function AddGlobal({ onClose }: { onClose(): void }) {
  const run = useRun()
  const [unit, setUnit] = useState<GlobalValue['unit']>('m')
  const [value, setValue] = useState<number | null>(null)
  return (
    <AddDialog title="Ajouter une valeur partagée" label="Nom" onClose={onClose} onAdd={(name) => run(`Valeur partagée ${quoted(name)}`, [addGlobal(newId(), name, unit, valueOf(value))])}>
      <Choice<GlobalValue['unit']> label="Nature" options={UNITS} value={unit} onChange={setUnit} />
      <NumberField
        label="Valeur" note={value === null ? 'Vide : demandée plus tard' : undefined} value={value} unit={unit} isPlain isSigned={unit === 'm'}
        onClear={() => (setValue(null), null)} onChange={(next) => (setValue(next), null)}
      />
    </AddDialog>
  )
}
