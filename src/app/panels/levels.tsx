import { useState } from 'react'
import { quoted } from '../../core/french'
import type { Id } from '../../core/types'
import { find } from '../../core/values'
import { useDesk } from '../context'
import { DOUBT, typeset } from '../number'
import { AddDialog } from '../parts/add-dialog'
import { NumberField } from '../parts/number-field'
import { TextField } from '../parts/text-field'
import { Sources } from '../sheets/sources'
import { LevelField } from './param-field'
import { RemoveLink } from './removal'
import { useRun } from './run'
import { addLevel, newId, usedText } from './value-commands'

export function LevelPage({ id }: { id: Id }) {
  const project = useDesk((state) => state.project)
  const run = useRun()
  const level = find(project.levels, id)
  if (!level) return null
  const used = usedText(project, 'levels', id)
  return (
    <>
      <TextField label="Nom" value={level.name} onChange={(text) => run(`Niveau ${text}`, [{ do: 'set', in: 'levels', id, field: ['name'], to: text }])} />
      <LevelField id={id} label="Hauteur" isQuiet />
      <p className="note is-quiet">{used ? `Le suivent : ${typeset(used)}.` : 'Rien ne suit encore ce niveau.'}</p>
      <Sources places={[{ in: 'levels', id }]} />
      <RemoveLink from="levels" id={id} name={level.name} />
    </>
  )
}

/** A level that no storey stands on, such as the top of a parapet. */
export function AddLevel({ onClose }: { onClose(): void }) {
  const run = useRun()
  const [elevation, setElevation] = useState<number | null>(null)
  return (
    <AddDialog title="Ajouter un niveau" label="Nom" onClose={onClose} onAdd={(name) => run(`Niveau ${quoted(name)}`, [addLevel(newId(), name, elevation)])}>
      <NumberField
        label="Hauteur" note={elevation === null ? 'Vide : demandée plus tard' : 'Depuis le niveau 0,00'} value={elevation} unit="m" doubtful={DOUBT.level} isPlain isSigned
        onClear={() => (setElevation(null), null)} onChange={(value) => (setElevation(value), null)}
      />
    </AddDialog>
  )
}
