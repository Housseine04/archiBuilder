import { useState } from 'react'
import type { Item } from '../../core/types'
import { models, modelOf } from '../../library'
import { useDesk, useShelf, useWorkshop } from '../context'
import { ColourField } from '../parts/colour-field'
import { NameDialog } from '../parts/name-dialog'
import { NumberField } from '../parts/number-field'
import { useRefusal } from '../parts/refusal'
import { SelectField } from '../parts/select-field'
import { common, setAll, type Some } from './common'
import { like, madeOf, replace, reshape, resize, sizeIn, type Axis } from './item-commands'
import { useRun } from './run'
import { newId } from './value-commands'

const AXES: ReadonlyArray<{ axis: Axis; name: string }> = [{ axis: 0, name: 'Largeur' }, { axis: 1, name: 'Profondeur' }, { axis: 2, name: 'Hauteur' }]
const MINE = 'mine/'

/** An object of the library, with the shape, the size and the colour that the architect gives it. */
export function ItemFields({ items }: { items: Some<Item> }) {
  const { shelf } = useWorkshop()
  const library = useShelf((state) => state.library)
  const project = useDesk((state) => state.project)
  const run = useRun()
  const { tell, refusal } = useRefusal()
  const [isKeeping, setIsKeeping] = useState(false)
  const id = common(items, (item) => item.model)?.value
  const model = id === undefined ? undefined : modelOf(id)
  const mine = library.flatMap((one) => (one.kind === 'item' ? [one] : []))
  const variant = common(items, (item) => item.variant ?? model?.variants[0]?.id)?.value
  const colour = common(items, (item) => item.colour)
  const rotation = common(items, (one) => one.rotation)?.value ?? null
  const [item] = items

  function choose(wanted: string) {
    const kept = mine.find((one) => MINE + one.id === wanted)
    const commands = kept ? like(items, kept.item) : replace(items, wanted)
    tell(run(`Meuble : ${kept?.name ?? modelOf(wanted)?.name ?? wanted}`, commands))
  }

  return (
    <section>
      <SelectField
        label="Meuble" value={id ?? null} isMixed={id === undefined} onChange={choose}
        options={[...mine.map((one) => ({ value: MINE + one.id, name: one.name, group: 'Ma bibliothèque' })), ...models.map(({ id, name, group }) => ({ value: id, name, group }))]}
      />
      {model && model.variants.length > 1 && (
        <SelectField label="Forme" value={variant ?? null} isMixed={variant === undefined} options={model.variants.map(({ id, name }) => ({ value: id, name }))} onChange={(next) => tell(run('Forme du meuble', reshape(items, next)))} />
      )}
      {AXES.map(({ axis, name }) => {
        const size = common(items, (one) => sizeIn(one)?.[axis] ?? null)?.value ?? null
        return (
          <NumberField
            key={axis} label={name} value={size} unit="m" empty="divers" isPlain={size === null}
            onChange={(value) => (value > 0 ? run(`${name} du meuble`, resize(items, axis, value)) : 'Il faut une valeur supérieure à zéro.')}
          />
        )
      })}
      <NumberField label="Rotation" value={rotation} unit="deg" empty="divers" isPlain={rotation === null} onChange={(value) => run('Rotation', setAll('elements', items, ['rotation'], value))} />
      <ColourField label="Couleur" value={colour?.value ?? null} none={colour ? 'Celles du modèle' : 'Plusieurs'} onChange={(next) => tell(run('Couleur du meuble', setAll('elements', items, ['colour'], next)))} />
      {(!colour || colour.value !== undefined) && <button type="button" className="link" onClick={() => tell(run('Couleurs du modèle', setAll('elements', items, ['colour'], null)))}>Revenir aux couleurs du modèle</button>}
      {refusal}
      {items.length === 1 && <button type="button" className="link" onClick={() => setIsKeeping(true)}>Garder dans ma bibliothèque</button>}
      {isKeeping && (
        <NameDialog
          title="Garder dans ma bibliothèque" label="Nom du meuble" name={item.name || model?.name || ''} action="Garder" onClose={() => setIsKeeping(false)}
          onName={(name) => { shelf.keepMine({ id: newId(), name, kind: 'item', item: madeOf(item) }); return null }}
        />
      )}
    </section>
  )
}
