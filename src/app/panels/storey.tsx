import { useState } from 'react'
import { quoted } from '../../core/french'
import { levelAbove, storeysOf } from '../../core/storeys'
import type { Id, Level, Storey } from '../../core/types'
import { find } from '../../core/values'
import { useDesk, useWorkshop } from '../context'
import { DOUBT, written } from '../number'
import { Dialog } from '../parts/dialog'
import { NumberField } from '../parts/number-field'
import { useRefusal } from '../parts/refusal'
import { SelectField } from '../parts/select-field'
import { TextField } from '../parts/text-field'
import { LevelField } from './param-field'
import { useRun } from './run'
import { contentsText, copyStorey, followingLevels, giveHeight, heightOfStorey, levelNames, levelsToChoose, removeStorey } from './storey-commands'

/** Everything that can be said of one storey. */
export function StoreyPage({ id }: { id: Id }) {
  const project = useDesk((state) => state.project)
  const run = useRun()
  const storey = find(project.storeys, id)
  if (!storey) return null
  const { name, level } = storey
  const following = followingLevels(project, storey)
  const height = heightOfStorey(project, storey)
  return (
    <>
      <TextField label="Nom" value={name} onChange={(text) => run(`Étage ${text}`, [{ do: 'set', in: 'storeys', id, field: ['name'], to: text }])} />
      <NumberField
        label="Hauteur, de sol à sol" value={height} unit="m" doubtful={DOUBT.size} isPlain={height === null}
        onChange={(next) => (next > 0 ? run(`Hauteur de ${name} : ${written(next, 'm')}`, giveHeight(project, storey, next)) : 'Il faut une valeur supérieure à zéro.')}
      />
      {following.length > 0 && <p className="note is-quiet">{storey.order < 0 ? 'Descendent' : 'Montent'} avec elle : {levelNames(following)}.</p>}
      <h3>Niveau du sol</h3>
      <LevelField id={level} />
      <p className="note is-quiet">Changé seul, il ne déplace aucun autre niveau.</p>
      <Contents storey={storey} />
      <Removal storey={storey} />
    </>
  )
}

/** What the storey holds, and what can be repeated here from another one. */
function Contents({ storey: { id, name } }: { storey: Storey }) {
  const project = useDesk((state) => state.project)
  const run = useRun()
  const { tell, refusal } = useRefusal()
  const [chosen, setChosen] = useState<Id | null>(null)
  const [levels, setLevels] = useState<Readonly<Record<Id, Id>>>({})
  const contents = contentsText(project, id)
  const others = storeysOf(project).filter((one) => one.id !== id).reverse()
  const source = find(project.storeys, chosen ?? '')
  const added = source && contentsText(project, source.id)
  const open = source ? levelsToChoose(project, source.id, id) : []
  /** What ends the storey above the source goes, if nothing else is said, to what ends this one. It is shown before. */
  const levelFor = (own: Level): Id | null => {
    const isEnd = levelAbove(project, source!)?.id === own.id
    return find(levels, own.id) ?? (isEnd ? levelAbove(project, find(project.storeys, id)!)?.id : undefined) ?? null
  }
  const pairs = open.map((own) => [own.id, levelFor(own)] as const)

  function copy() {
    const reason = run(`Copie de ${source!.name} sur ${name}`, copyStorey(project, source!.id, id, { levels: Object.fromEntries(pairs) as Record<Id, Id> }))
    tell(reason)
    if (!reason) setChosen(null)
  }

  return (
    <>
      <h3>Contenu</h3>
      <p className="note">{contents ?? 'Cet étage est vide.'}</p>
      {others.length > 0 && <SelectField label="Copier ici" value={chosen} empty="Un étage" options={others.map((one) => ({ value: one.id, name: one.name }))} onChange={(next) => { setChosen(next); setLevels({}) }} />}
      {source && (
        <>
          <p className="note is-quiet">Ajoute : {added ?? 'rien, cet étage est vide'}.{contents && ' Ce qui est déjà ici reste.'}</p>
          {open.map((own) => (
            <SelectField
              key={own.id} label={`Ce qui suit ${quoted(own.name)} suivra`} value={levelFor(own)} empty="Un niveau"
              options={Object.values(project.levels).map((level) => ({ value: level.id, name: level.name }))} onChange={(next) => setLevels({ ...levels, [own.id]: next })}
            />
          ))}
          <button type="button" className="button is-wide" disabled={!added || pairs.some(([, level]) => level === null)} onClick={copy}>Copier {source.name} sur {name}</button>
        </>
      )}
      {refusal}
    </>
  )
}

function Removal({ storey }: { storey: Storey }) {
  const project = useDesk((state) => state.project)
  const run = useRun()
  const { tell, refusal } = useRefusal()
  const [isAsking, setIsAsking] = useState(false)
  const { stage } = useWorkshop()
  const contents = contentsText(project, storey.id)
  const close = () => setIsAsking(false)
  function remove() {
    close()
    const reason = run(`Suppression de ${storey.name}`, removeStorey(project, storey))
    tell(reason)
    // The maquette does not go on showing a storey that is gone. Its page closes by itself.
    if (!reason && stage.state.get().display.storey === storey.id) stage.show({ storey: null })
  }
  return (
    <>
      {refusal}
      <button type="button" className="link is-removing" onClick={() => setIsAsking(true)}>Supprimer l'étage</button>
      {isAsking && (
        <Dialog title={`Supprimer l'étage ${quoted(storey.name)} ?`} onClose={close}>
          <p>{contents ? `Avec lui : ${contents}.` : 'Cet étage est vide.'}</p>
          <div className="dialog-buttons">
            <button type="button" className="button" onClick={close}>Garder</button>
            <button type="button" className="button is-main" onClick={remove}>Supprimer</button>
          </div>
        </Dialog>
      )}
    </>
  )
}
