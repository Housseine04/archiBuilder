import { useState } from 'react'
import type { Command, Item } from '../../core/types'
import { people, personOf, type PersonChoice } from '../../library'
import { useWorkshop } from '../context'
import { common, setAll, type Some } from '../panels/common'
import { madeOf } from '../panels/item-commands'
import { useRun } from '../panels/run'
import { newId } from '../panels/value-commands'
import { NameDialog } from '../parts/name-dialog'
import { NumberField } from '../parts/number-field'
import { useRefusal } from '../parts/refusal'
import { SelectField } from '../parts/select-field'
import { withPosture } from './choice'
import { PersonFields } from './fields'
import { PersonPicture } from './picture'

/** What changes when someone becomes someone else, at the same place. */
const become = (item: Item, { model, variant, colour }: PersonChoice): Command[] =>
  ([['model', model], ['variant', variant ?? null], ['colour', colour ?? null]] as const).flatMap(([field, to]) => setAll('elements', [item], [field], to))

/** People who are already in the project. Each one keeps its own look when several take another posture. */
export function PeopleFields({ items }: { items: Some<Item> }) {
  const { shelf } = useWorkshop()
  const run = useRun()
  const { tell, refusal } = useRefusal()
  const [isKeeping, setIsKeeping] = useState(false)
  const [item] = items
  const isOne = items.length === 1
  const posture = common(items, ({ model }) => model)
  const rotation = common(items, (one) => one.rotation)?.value ?? null
  return (
    <section className="people-chosen">
      {isOne && <PersonPicture {...item} />}
      <SelectField
        label="Posture" value={posture?.value ?? null} isMixed={!posture} options={people.map(({ id, name }) => ({ value: id, name }))}
        onChange={(model) => tell(run(`Posture : ${personOf(model)!.name}`, items.flatMap((one) => (one.model === model ? [] : become(one, withPosture(one, model))))))}
      />
      <NumberField label="Rotation" value={rotation} unit="deg" empty="divers" isPlain={rotation === null} onChange={(value) => run('Rotation', setAll('elements', items, ['rotation'], value))} />
      {isOne && <PersonFields choice={item} onChange={(next) => tell(run('Allure de la personne', become(item, next)))} />}
      {refusal}
      {isOne && <button type="button" className="link" onClick={() => setIsKeeping(true)}>Garder dans ma bibliothèque</button>}
      {isKeeping && (
        <NameDialog
          title="Garder dans ma bibliothèque" label="Nom de la personne" name={item.name || personOf(item.model)!.name} action="Garder" onClose={() => setIsKeeping(false)}
          onName={(name) => { shelf.keepMine({ id: newId(), name, kind: 'item', item: madeOf(item) }); return null }}
        />
      )}
    </section>
  )
}
