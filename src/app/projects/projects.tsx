import { useRef, useState } from 'react'
import type { Id, Project } from '../../core/types'
import type { Online } from '../../online/online'
import type { Site } from '../../online/site'
import { useStore } from '../store'
import { blank, type Desk } from '../desk'
import { EXAMPLES, type ExampleId } from '../examples'
import type { Kept, SavedView } from '../keep'
import { typeset } from '../number'
import { isInstalled, isTablet } from '../online/device'
import { HomeScreen } from '../online/home-screen'
import { OnlineProjects } from '../online/online-projects'
import { canGoOnline, isListed, keptHere, type Spot } from '../opening'
import { Dialog } from '../parts/dialog'
import { Icon } from '../parts/icons'
import { NameDialog } from '../parts/name-dialog'
import { KEEPING_DAYS, type Shelf } from '../shelf'
import { KeepingLine } from '../keeping'
import { duplicate, nameOf, readFile, remove, rename, saveCopy, takeBack } from './actions'
import { isLeaving } from './bring'
import { Card } from './card'
import { CopyKept } from './copy-dialog'
import { hasBeside, type Came } from './file'
import { NewProject } from './new-project'
import { troubleOf, TROUBLES, type Trouble } from './trouble'

interface ProjectsProps {
  shelf: Shelf
  /** The project that is open behind the list. */
  desk: Desk | null
  /** Why the last one could not be opened. */
  trouble: { id: Id; is: Trouble | 'removed' } | null
  onTrouble(): void
  online: Online
  site: Site
  onOpen(spot: Spot): void
  /** A new project, or the one of a file: that one has a copy already. */
  /** `came`: what a copy brought beside the project. */
  onMake(project: Project, views: SavedView[], where: Spot['where'], copied?: number, came?: Came): void
  onBring(kept: Kept): void
  onSignIn(): void
  onAccount(): void
}

/** From this number on, one looks for a project by its name. */
const MANY = 9
const DAY = 24 * 60 * 60 * 1000
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

type Asked = { what: 'rename' | 'remove' | 'reset'; kept: Kept }

/** Every project of the architect, online and on this device, the last changed first, then the two invented ones. */
export function Projects({ shelf, desk, online, site, trouble, onTrouble, onOpen, onMake, onBring, onSignIn, onAccount }: ProjectsProps) {
  const all = useStore(shelf.state, (state) => state.all)
  const [search, setSearch] = useState('')
  const [asked, setAsked] = useState<Asked | null>(null)
  const [refusal, setRefusal] = useState<string | null>(null)
  /** Projects whose sheets have pictures, or which have surroundings: what goes into their files is said first. */
  const [copied, setCopied] = useState<Kept[] | null>(null)
  const [isStarting, setIsStarting] = useState(false)
  const [isInstalling, setIsInstalling] = useState(false)
  const file = useRef<HTMLInputElement>(null)

  const hasService = site !== 'alone'
  const isIn = useStore(online.account.state, ({ me }) => hasService && me?.isSignedIn === true)
  const isLost = useStore(online.connection.state, (state) => state.isLost)
  const cards = useStore(online.state, (state) => state.cards)
  const count = isIn ? cards.filter((card) => !card.removed).length : 0
  const leaving = isIn ? [...all.values()].filter((kept) => isLeaving(kept, cards)) : []
  const own = [...all.values()].filter((kept) => kept.example === null && kept.removed === null && !leaving.includes(kept)).sort((a, b) => b.changed - a.changed)
  const removed = [...all.values()].filter((one) => one.removed !== null).sort((a, b) => b.removed! - a.removed!)
  const isFound = (name: string) => plain(name).includes(plain(search.trim()))
  const shown = own.filter((kept) => isFound(nameOf(kept)))
  const examples = (Object.keys(EXAMPLES) as ExampleId[]).map((id) => all.get(id) ?? blank(id, id, null)).filter((kept) => isListed(kept, site))
  const broken = trouble && all.get(trouble.id)

  const copy = (...kept: Kept[]) => (kept.some(({ project }) => hasBeside(project)) ? setCopied(kept) : void saveCopy(shelf, ...kept))

  async function take(chosen: File | undefined) {
    if (!chosen) return
    const copy = await readFile(chosen)
    if (typeof copy === 'string') setRefusal(copy)
    else onMake(copy.project, copy.views, isIn && !isLost ? 'online' : 'here', Date.now(), copy)
  }

  if (isStarting) return <NewProject shelf={shelf} online={isIn ? online : null} onClose={() => setIsStarting(false)} onDone={(project, where) => onMake(project, [], where)} />
  function actionsOf(kept: Kept) {
    const is = troubleOf(kept)
    if (is === 'newer') return []
    return [
      ...(is ? [] : [{ name: 'Renommer', onChoose: () => setAsked({ what: 'rename', kept }) }, { name: 'Dupliquer', onChoose: () => void duplicate(shelf, kept) }]),
      ...(isIn && !isLost && canGoOnline(kept) ? [{ name: 'Mettre en ligne', onChoose: () => onBring(kept) }] : []),
      ...(kept.project || kept.example ? [{ name: 'Enregistrer une copie', onChoose: () => copy(kept) }] : []),
      { name: 'Supprimer', onChoose: () => setAsked({ what: 'remove', kept }) },
    ]
  }
  const section = hasService && <OnlineProjects online={online} leaving={leaving} isFound={isFound} onBring={onBring} onOpen={(id) => onOpen({ where: 'online', id })} onSignIn={onSignIn} onAccount={onAccount} />

  return (
    <div className="projects">
      <div className="projects-page">
        <header>
          <h1>Projets</h1>
          {own.length + count >= MANY && (
            <label className="search"><Icon name="search" /><input type="search" aria-label="Chercher un projet" placeholder="Chercher" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
          )}
          <button type="button" className="button" onClick={() => file.current?.click()}>Ouvrir un fichier</button>
          <button type="button" className="button is-main" onClick={() => setIsStarting(true)}>Nouveau projet</button>
          {/* No list of accepted files: the iPad would show those of the app in grey. */}
          <input ref={file} type="file" hidden aria-label="Fichier de projet" onChange={(event) => { void take(event.target.files?.[0]); event.target.value = '' }} />
        </header>
        {!shelf.isRead && <p className="refusal" role="alert">Les projets gardés sur cet appareil n'ont pas pu être lus. Rechargez la page. Si le message revient, ce navigateur ne garde rien, comme en navigation privée : enregistrez une copie de votre travail avant de fermer.</p>}
        <KeepingLine shelf={shelf} />
        {isTablet() && !isInstalled() && (
          <p className="projects-advice">
            <span>{own.length > 0 ? "Safari peut effacer ce qui n'est gardé que sur cet iPad." : "Depuis l'écran d'accueil, l'app s'ouvre en plein écran et garde ses fichiers."}</span>
            <button type="button" className="link" onClick={() => setIsInstalling(true)}>Installer l'app</button>
          </p>
        )}
        {isIn && section}
        {isIn && own.length > 0 && <h2>Sur cet appareil seulement</h2>}
        {!isIn && own.length === 0 && shelf.isRead && <p className="projects-none">Vos projets apparaîtront ici. Ils restent sur cet appareil.</p>}
        {own.length > 0 && shown.length === 0 && <p className="projects-none">Aucun projet de ce nom.</p>}
        {(!isIn || own.length > 0) && <ul className="cards" aria-label="Mes projets">{shown.map((kept) => <Card key={kept.id} kept={kept} onOpen={() => onOpen({ where: 'here', id: kept.id })} actions={actionsOf(kept)} />)}</ul>}
        {!isIn && section}

        {examples.length > 0 && <h2>Exemples</h2>}
        {examples.length > 0 && (
          <ul className="cards is-small" aria-label="Exemples">
            {examples.map((kept) => (
              <Card
                key={kept.id} kept={kept} onOpen={() => onOpen({ where: 'here', id: kept.id })}
                actions={[
                  ...(troubleOf(kept) ? [] : [{ name: 'Dupliquer dans mes projets', onChoose: () => void duplicate(shelf, kept) }]),
                  ...(kept.changed > 0 ? [{ name: "Revenir à l'exemple d'origine", onChoose: () => setAsked({ what: 'reset', kept }) }] : []),
                ]}
              />
            ))}
          </ul>
        )}

        {removed.length > 0 && (
          <details className="fold removed">
            <summary><span>{isIn ? 'Retirés récemment de cet appareil' : 'Supprimés récemment'}</span><span className="figure">{removed.length}</span><Icon name="down" /></summary>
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

      {isInstalling && <HomeScreen left={keptHere(all.values()).length} onSave={() => copy(...keptHere(all.values()).filter((kept) => !troubleOf(kept)))} onClose={() => setIsInstalling(false)} />}
      {copied && <CopyKept shelf={shelf} all={copied} onClose={() => setCopied(null)} />}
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
