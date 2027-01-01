import { useRef, useState } from 'react'
import type { Id } from '../../core/types'
import { useStore } from '../store'
import { blank, type Desk } from '../desk'
import { EXAMPLES, type ExampleId } from '../examples'
import type { Kept } from '../keep'
import { typeset } from '../number'
import { Dialog } from '../parts/dialog'
import { Icon } from '../parts/icons'
import { NameDialog } from '../parts/name-dialog'
import { KEEPING_DAYS, type Shelf } from '../shelf'
import { KeepingLine } from '../keeping'
import { duplicate, nameOf, openFile, remove, rename, saveCopy, takeBack } from './actions'
import { Card } from './card'
import { NewProject } from './new-project'
import { troubleOf, TROUBLES, type Trouble } from './trouble'

interface ProjectsProps {
  shelf: Shelf
  /** The project that is open behind the list. */
  desk: Desk | null
  /** Why the last one could not be opened. */
  trouble: { id: Id; is: Trouble | 'removed' } | null
  onTrouble(): void
  onOpen(id: Id): void
}

/** From this number on, one looks for a project by its name. */
const MANY = 9
const DAY = 24 * 60 * 60 * 1000
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

type Asked = { what: 'rename' | 'remove' | 'reset'; kept: Kept }

/** Every project of the architect, the last changed first, then the two invented ones. */
export function Projects({ shelf, desk, trouble, onTrouble, onOpen }: ProjectsProps) {
  const all = useStore(shelf.state, (state) => state.all)
  const [search, setSearch] = useState('')
  const [asked, setAsked] = useState<Asked | null>(null)
  const [refusal, setRefusal] = useState<string | null>(null)
  const [isStarting, setIsStarting] = useState(false)
  const file = useRef<HTMLInputElement>(null)

  const own = [...all.values()].filter(({ example, removed }) => example === null && removed === null).sort((a, b) => b.changed - a.changed)
  const removed = [...all.values()].filter((one) => one.removed !== null).sort((a, b) => b.removed! - a.removed!)
  const shown = own.filter((kept) => plain(nameOf(kept)).includes(plain(search.trim())))
  const broken = trouble && all.get(trouble.id)

  async function take(chosen: File | undefined) {
    if (!chosen) return
    const result = await openFile(shelf, chosen)
    if (typeof result === 'string') setRefusal(result)
    else onOpen(result.id)
  }

  if (isStarting) return <NewProject shelf={shelf} onClose={() => setIsStarting(false)} onDone={onOpen} />
  function actionsOf(kept: Kept) {
    const is = troubleOf(kept)
    if (is === 'newer') return []
    return [
      ...(is ? [] : [{ name: 'Renommer', onChoose: () => setAsked({ what: 'rename', kept }) }, { name: 'Dupliquer', onChoose: () => void duplicate(shelf, kept) }]),
      ...(kept.project || kept.example ? [{ name: 'Enregistrer une copie', onChoose: () => void saveCopy(shelf, kept) }] : []),
      { name: 'Supprimer', onChoose: () => setAsked({ what: 'remove', kept }) },
    ]
  }
  const exampleOf = (id: ExampleId): Kept => all.get(id) ?? blank(id, id, null)

  return (
    <div className="projects">
      <div className="projects-page">
        <header>
          <h1>Projets</h1>
          {own.length >= MANY && (
            <label className="search"><Icon name="search" /><input type="search" aria-label="Chercher un projet" placeholder="Chercher" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
          )}
          <button type="button" className="button" onClick={() => file.current?.click()}>Ouvrir un fichier</button>
          <button type="button" className="button is-main" onClick={() => setIsStarting(true)}>Nouveau projet</button>
          {/* No list of accepted files: the iPad would show those of the app in grey. */}
          <input ref={file} type="file" hidden aria-label="Fichier de projet" onChange={(event) => { void take(event.target.files?.[0]); event.target.value = '' }} />
        </header>
        {!shelf.isRead && <p className="refusal" role="alert">Les projets gardés sur cet appareil n'ont pas pu être lus. Rechargez la page. Si le message revient, ce navigateur ne garde rien, comme en navigation privée : enregistrez une copie de votre travail avant de fermer.</p>}
        <KeepingLine shelf={shelf} />
        {own.length === 0 && shelf.isRead && <p className="projects-none">Vos projets apparaîtront ici. Ils restent sur cet appareil.</p>}
        {own.length > 0 && shown.length === 0 && <p className="projects-none">Aucun projet de ce nom.</p>}
        <ul className="cards" aria-label="Mes projets">{shown.map((kept) => <Card key={kept.id} kept={kept} onOpen={() => onOpen(kept.id)} actions={actionsOf(kept)} />)}</ul>

        <h2>Exemples</h2>
        <ul className="cards is-small" aria-label="Exemples">
          {(Object.keys(EXAMPLES) as ExampleId[]).map(exampleOf).map((kept) => (
            <Card
              key={kept.id} kept={kept} onOpen={() => onOpen(kept.id)}
              actions={[
                ...(troubleOf(kept) ? [] : [{ name: 'Dupliquer dans mes projets', onChoose: () => void duplicate(shelf, kept) }]),
                ...(kept.changed > 0 ? [{ name: "Revenir à l'exemple d'origine", onChoose: () => setAsked({ what: 'reset', kept }) }] : []),
              ]}
            />
          ))}
        </ul>

        {removed.length > 0 && (
          <details className="fold removed">
            <summary><span>Supprimés récemment</span><span className="figure">{removed.length}</span><Icon name="down" /></summary>
            <ul className="rows">
              {removed.map((kept) => (
                <li key={kept.id}>
                  <span className="removed-name">{nameOf(kept)}<small>{leftText(kept)}</small></span>
                  <button type="button" className="button" onClick={() => takeBack(shelf, kept)}>Reprendre</button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>

      {asked?.what === 'rename' && (
        <NameDialog title="Renommer le projet" label="Nom du projet" name={nameOf(asked.kept)} onName={(name) => rename(shelf, desk, asked.kept, name)} onClose={() => setAsked(null)} />
      )}
      {asked?.what === 'remove' && (
        <Dialog title={typeset(`Supprimer « ${nameOf(asked.kept)} » ?`)} onClose={() => setAsked(null)}>
          <p>{typeset(`Vous pourrez le reprendre pendant ${KEEPING_DAYS} jours, dans « Supprimés récemment ».`)}</p>
          <div className="dialog-buttons">
            <button type="button" className="button" onClick={() => setAsked(null)}>Garder</button>
            <button type="button" className="button is-main" onClick={() => { remove(shelf, asked.kept); setAsked(null) }}>Supprimer</button>
          </div>
        </Dialog>
      )}
      {asked?.what === 'reset' && <ResetDialog onClose={() => setAsked(null)} onReset={() => reset(asked.kept)} />}
      {refusal && (
        <Dialog title="Ouvrir un fichier" onClose={() => setRefusal(null)}>
          <p role="alert">{typeset(refusal)}</p>
          <div className="dialog-buttons"><button type="button" className="button is-main" onClick={() => setRefusal(null)}>Fermer</button></div>
        </Dialog>
      )}
      {trouble && broken && (
        <Dialog title={nameOf(broken)} onClose={onTrouble}>
          <p role="alert">{TROUBLES[trouble.is]}</p>
          {trouble.is === 'damaged' && !broken.example && <p>{typeset('Si vous en avez une copie, ouvrez-la avec « Ouvrir un fichier ».')}</p>}
          {trouble.is === 'removed' && <p>{typeset('Vous pouvez le reprendre, maintenant ou plus tard, dans « Supprimés récemment ».')}</p>}
          <div className="dialog-buttons">
            {trouble.is === 'newer' && <button type="button" className="button is-main" onClick={() => location.reload()}>Recharger la page</button>}
            {trouble.is === 'damaged' && broken.example && <button type="button" className="button" onClick={() => { reset(broken); onTrouble() }}>Revenir à l'exemple d'origine</button>}
            {trouble.is === 'removed' && <button type="button" className="button is-main" onClick={() => { takeBack(shelf, broken); onTrouble() }}>Reprendre</button>}
            <button type="button" className="button" onClick={onTrouble}>Fermer</button>
          </div>
        </Dialog>
      )}
    </div>
  )

  function reset(kept: Kept) {
    if (desk?.state.get().id === kept.id) desk.reset()
    else shelf.put({ ...blank(kept.id, kept.example, null), opened: kept.opened })
  }
}

export function ResetDialog({ onReset, onClose }: { onReset(): void; onClose(): void }) {
  return (
    <Dialog title="Revenir à l'exemple d'origine ?" onClose={onClose}>
      <p>Vos changements et vos vues de cet exemple seront effacés.</p>
      <div className="dialog-buttons">
        <button type="button" className="button" onClick={onClose}>Garder mes changements</button>
        <button type="button" className="button is-main" onClick={() => { onClose(); onReset() }}>Tout effacer</button>
      </div>
    </Dialog>
  )
}

function leftText({ removed }: Kept): string {
  const left = Math.max(1, Math.ceil(KEEPING_DAYS - (Date.now() - removed!) / DAY))
  return left > 1 ? `encore ${left} jours` : 'encore un jour'
}
