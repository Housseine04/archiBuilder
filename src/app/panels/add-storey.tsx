import { useState } from 'react'
import { metres, quoted } from '../../core/french'
import { levelAbove, storeysOf } from '../../core/storeys'
import type { Id } from '../../core/types'
import { find } from '../../core/values'
import { useDesk, useWorkshop } from '../context'
import { DOUBT, typeset } from '../number'
import { Dialog } from '../parts/dialog'
import { NumberField } from '../parts/number-field'
import { SelectField } from '../parts/select-field'
import { Switch } from '../parts/switch'
import { TextField } from '../parts/text-field'
import { isWaiting } from '../parts/waiting'
import { addStorey, heightOfStorey, nextName, roofsToLift, type NewStorey } from './storey-commands'

/** A new storey, empty or like another one. What happens to the levels and to the roof is said before. */
export function AddStorey({ side, onClose }: { side: NewStorey['side']; onClose(): void }) {
  const { desk } = useWorkshop()
  const project = useDesk((state) => state.project)
  const [name, setName] = useState(() => nextName(project, side))
  const [height, setHeight] = useState<number | null>(null)
  const [copies, setCopies] = useState<Id | null>(null)
  const [liftsRoof, setLiftsRoof] = useState(false)
  const [refusal, setRefusal] = useState<string | null>(null)

  const storeys = storeysOf(project)
  const last = storeys.at(-1)
  const top = side === 'above' && last ? levelAbove(project, last) : null
  const hasRoof = side === 'above' && roofsToLift(project).length > 0
  // The height that the architect gave the copied storey, or its neighbour, may be the same again.
  const like = find(project.storeys, copies ?? '') ?? (side === 'above' ? last : storeys[0])
  const same = like ? heightOfStorey(project, like) : null

  function create(form: Element | null) {
    if (isWaiting(form)) return
    const reason = desk.run(`Étage ${name}`, addStorey(project, { side, name, height, copies, liftsRoof: hasRoof && liftsRoof }))
    setRefusal(reason)
    if (!reason) onClose()
  }

  return (
    <Dialog title={storeys.length === 0 ? 'Ajouter un étage' : side === 'above' ? 'Ajouter un étage au-dessus' : 'Ajouter un étage au-dessous'} onClose={onClose}>
      <div className="stack">
        <TextField label="Nom" value={name} onChange={(text) => (text ? (setName(text), null) : 'Il faut un nom.')} />
        <NumberField
          label="Hauteur, de sol à sol" value={height} unit="m" doubtful={DOUBT.size} isPlain
          onClear={() => (setHeight(null), null)} onChange={(value) => (value > 0 ? (setHeight(value), null) : 'Il faut une valeur supérieure à zéro.')}
          note={height === null ? 'Vide : demandée plus tard' : undefined}
          action={height === null && same !== null && <button type="button" className="link" onClick={() => setHeight(same)}>Comme {like!.name}, {typeset(metres(same))}</button>}
        />
        {storeys.length > 0 && (
          <SelectField label="Contenu" value={copies} options={[...storeys].reverse().map((storey) => ({ value: storey.id, name: `Copie de ${storey.name}` }))} none={{ name: 'Vide', onChoose: () => setCopies(null) }} onChange={setCopies} />
        )}
        {hasRoof && <Switch label={`Poser la toiture sur ${name}`} isOn={liftsRoof} onChange={setLiftsRoof} />}
      </div>
      {top && <p className="note is-quiet">L'étage se pose sur le niveau {quoted(top.name)}, qui prend son nom. Un nouveau niveau {quoted(top.name)} termine le bâtiment.{hasRoof && !liftsRoof ? ' La toiture reste où elle est.' : ''}</p>}
      {refusal && <p className="refusal" role="alert">{typeset(refusal)}</p>}
      <div className="dialog-buttons">
        <button type="button" className="button" onClick={onClose}>Annuler</button>
        <button type="button" className="button is-main" onClick={(event) => create(event.currentTarget.closest('dialog'))}>Ajouter</button>
      </div>
    </Dialog>
  )
}
