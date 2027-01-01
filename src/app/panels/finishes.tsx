import { useState } from 'react'
import { quoted } from '../../core/french'
import type { Finish, Id } from '../../core/types'
import { find } from '../../core/values'
import { useDesk, useShelf, useWorkshop } from '../context'
import { isSameLook } from '../facade'
import { typeset } from '../number'
import { AddDialog } from '../parts/add-dialog'
import { ColourField } from '../parts/colour-field'
import { Icon } from '../parts/icons'
import { SelectField } from '../parts/select-field'
import { Swatch } from '../parts/swatch'
import { TextField } from '../parts/text-field'
import { PATTERNS } from './finish-names'
import { usePanel } from './pages'
import { RemoveLink } from './removal'
import { useRun } from './run'
import { newId, usedText } from './value-commands'

const KINDS = (Object.keys(PATTERNS) as Array<Finish['pattern']>).map((value) => ({ value, name: PATTERNS[value] }))

/** The finishes of this project. */
export function FinishesPage() {
  const project = useDesk((state) => state.project)
  const { open } = usePanel()
  const [isAdding, setIsAdding] = useState(false)
  const openFinish = (id: Id) => open({ title: (now) => now.finishes[id]?.name ?? null, view: <FinishPage id={id} /> })
  const finishes = Object.values(project.finishes)
  return (
    <>
      {finishes.length === 0 && <p className="note">Aucune finition. Celles que vous donnez à un mur ou à une pièce arrivent ici.</p>}
      <ul className="rows">
        {finishes.map((finish) => (
          <li key={finish.id}>
            <button type="button" className="with-swatch" onClick={() => openFinish(finish.id)}>
              <Swatch finish={finish} /><span>{finish.name}<small>{typeset(usedText(project, 'finishes', finish.id) ?? 'aucun élément')}</small></span><Icon name="next" />
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="button is-wide" onClick={() => setIsAdding(true)}>Ajouter une finition</button>
      {isAdding && <AddFinish onClose={() => setIsAdding(false)} onAdded={openFinish} />}
    </>
  )
}

function FinishPage({ id }: { id: Id }) {
  const { shelf } = useWorkshop()
  const project = useDesk((state) => state.project)
  const library = useShelf((state) => state.library)
  const run = useRun()
  const finish = find(project.finishes, id)
  if (!finish) return null
  const { name, pattern, colour } = finish
  const set = (field: keyof Finish, to: string, label: string) => run(label, [{ do: 'set', in: 'finishes', id, field: [field], to }])
  const used = usedText(project, 'finishes', id)
  const isMine = library.some((one) => one.kind === 'finish' && isSameLook(one.finish, finish))
  return (
    <>
      <div className="finish-picture"><Swatch finish={finish} /></div>
      <TextField label="Nom" value={name} onChange={(text) => set('name', text, `Finition ${quoted(text)}`)} />
      <SelectField label="Matière" value={pattern} options={KINDS} onChange={(next) => set('pattern', next, `${name} : ${PATTERNS[next].toLowerCase()}`)} />
      <ColourField label="Couleur" value={colour} onChange={(next) => set('colour', next, `${name} : couleur`)} />
      <p className="note is-quiet">{used ? `Un changement se voit sur : ${typeset(used)}.` : 'Rien ne porte encore cette finition.'}</p>
      {isMine
        ? <p className="note is-quiet">Gardée dans ma bibliothèque, pour tous les projets.</p>
        : <button type="button" className="link" onClick={() => shelf.keepMine({ id: newId(), name, kind: 'finish', finish: { pattern, colour } })}>Garder dans ma bibliothèque</button>}
      <RemoveLink from="finishes" id={id} name={name} />
    </>
  )
}

/** The pattern and the colour are chosen on a sample, which shows them at once. */
function AddFinish({ onClose, onAdded }: { onClose(): void; onAdded(id: Id): void }) {
  const run = useRun()
  const [pattern, setPattern] = useState<Finish['pattern']>('plain')
  const [colour, setColour] = useState('#ffffff')
  return (
    <AddDialog
      title="Ajouter une finition" label="Nom" onClose={onClose}
      onAdd={(name) => {
        const id = newId()
        const reason = run(`Finition ${quoted(name)}`, [{ do: 'add', to: 'finishes', entry: { id, name, pattern, colour } }])
        if (!reason) onAdded(id)
        return reason
      }}
    >
      <SelectField<Finish['pattern']> label="Matière" value={pattern} options={KINDS} onChange={setPattern} />
      <ColourField label="Couleur" value={colour} onChange={setColour} />
      <div className="finish-picture"><Swatch finish={{ pattern, colour }} /></div>
    </AddDialog>
  )
}
