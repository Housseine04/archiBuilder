import { Suspense, useEffect, useState } from 'react'
import type { Id, Project } from '../../core/types'
import { addressOf } from '../../online/api'
import type { Online } from '../../online/online'
import type { Opened, ProjectCard } from '../../online/types'
import type { Kept } from '../keep'
import { typeset } from '../number'
import { Dialog } from '../parts/dialog'
import { Icon } from '../parts/icons'
import { later } from '../parts/later'
import { Menu } from '../parts/menu'
import { NameDialog } from '../parts/name-dialog'
import { PlanPicture } from '../parts/plan-picture'
import { useStore } from '../store'
import { sizeText } from './size'
import { UndoDialog } from './undo-dialog'
import { useTask } from './use-task'
import { onDay } from './when'

interface OnlineProjectsProps {
  online: Online
  /** Projects of this device that are in the list already, and whose files did not all arrive. */
  leaving: readonly Kept[]
  /** Whether a project of this name is one that is looked for. */
  isFound(name: string): boolean
  onOpen(id: Id): void
  onBring(kept: Kept): void
  onSignIn(): void
  onAccount(): void
}

const LinksDialog = later(() => import('./links').then((made) => made.LinksDialog))

const PERHAPS = "La connexion a été perdue en route. La liste montrera si c'est fait : regardez-la avant de recommencer."

type Asked = { what: 'rename' | 'remove'; card: ProjectCard } | { what: 'links'; card: ProjectCard; project: Project } | { what: 'undo'; card: ProjectCard; opened: Opened }

/** The part of the list that is online: the same on every device of the architect. */
export function OnlineProjects({ online, leaving, isFound, onOpen, onBring, onSignIn, onAccount }: OnlineProjectsProps) {
  const me = useStore(online.account.state, (state) => state.me)
  const isLost = useStore(online.connection.state, (state) => state.isLost)
  const { cards, storage, offline, left } = useStore(online.state, (state) => state)
  const [asked, setAsked] = useState<Asked | null>(null)
  const { run, refusal } = useTask()
  useEffect(() => { void online.refresh() }, [online])
  /** What the list shows once it is done. */
  const act = (job: () => Promise<void>) => void run(job, PERHAPS)

  if (!me?.isSignedIn) {
    return (
      <section className="online-projects">
        <h2>En ligne</h2>
        <p className="projects-none">Un projet en ligne s'ouvre sur tous vos appareils et peut être montré à vos clients par un lien.</p>
        <button type="button" className="button" disabled={isLost} onClick={onSignIn}>Se connecter</button>
        {isLost && <p className="note is-quiet">Pas de connexion.</p>}
      </section>
    )
  }

  const latest = [...cards].sort((a, b) => b.changed - a.changed)
  const there = latest.filter((card) => !card.removed)
  const active = there.filter((card) => !card.isArchived && isFound(card.name))
  const archived = there.filter((card) => card.isArchived && isFound(card.name))
  const removed = latest.filter((card) => card.removed)

  async function showLinks(card: ProjectCard) {
    await run(async () => {
      const { project } = await online.client.ask('GET /api/projects/:id', { at: { id: card.id } })
      setAsked({ what: 'links', card, project })
    })
  }
  const showLastStep = (card: ProjectCard) => run(async () => {
    setAsked({ what: 'undo', card, opened: await online.client.ask('GET /api/projects/:id', { at: { id: card.id } }) })
  })

  const leavingAs = (card: ProjectCard) => leaving.find(({ sent }) => sent!.as === card.id)
  const actionsOf = (card: ProjectCard) => (isLost ? [] : [
    ...[leavingAs(card)].flatMap((kept) => (kept ? [{ name: "Terminer l'envoi", onChoose: () => onBring(kept) }] : [])),
    { name: 'Liens pour vos clients', onChoose: () => void showLinks(card) },
    { name: 'Renommer', onChoose: () => setAsked({ what: 'rename', card }) },
    { name: 'Dupliquer', onChoose: () => act(() => online.duplicate(card.id, `${card.name} (copie)`)) },
    { name: 'Annuler la dernière étape', onChoose: () => void showLastStep(card) },
    { name: 'Télécharger une copie complète', onChoose: () => void run(() => download(online, card.id)) },
    { name: card.isArchived ? 'Sortir des archives' : 'Archiver', onChoose: () => act(() => online.change(card.id, { isArchived: !card.isArchived })) },
    { name: 'Supprimer', onChoose: () => setAsked({ what: 'remove', card }) },
  ])
  const list = (some: ProjectCard[], label: string) => (
    <ul className="cards" aria-label={label}>
      {some.map((card) => <OnlineCard key={card.id} online={online} card={card} isHere={offline.has(card.id)} due={leavingAs(card) ? 'Envoi inachevé : des fichiers manquent encore' : left.has(card.id) ? 'Des changements ne sont pas encore en ligne' : null} isLost={isLost} actions={actionsOf(card)} onOpen={() => onOpen(card.id)} />)}
    </ul>
  )

  return (
    <section className="online-projects">
      <header>
        <h2>En ligne</h2>
        <button type="button" className="link" disabled={isLost} onClick={onAccount}>Compte et appareils</button>
      </header>
      {isLost && <p className="note">Pas de connexion. Les projets déjà ouverts ici peuvent être regardés, pas changés.</p>}
      {refusal}
      {there.length === 0 && storage !== null && <p className="projects-none">Aucun projet en ligne.</p>}
      {there.length > 0 && active.length + archived.length === 0 && <p className="projects-none">Aucun projet de ce nom.</p>}
      {list(active, 'Projets en ligne')}
      {archived.length > 0 && (
        <details className="fold removed">
          <summary><span>Archives</span><span className="figure">{archived.length}</span><Icon name="down" /></summary>
          {list(archived, 'Projets archivés')}
        </details>
      )}
      {removed.length > 0 && (
        <details className="fold removed" open={removed.some((card) => left.has(card.id))}>
          <summary><span>Supprimés récemment</span><span className="figure">{removed.length}</span><Icon name="down" /></summary>
          <ul className="rows">
            {removed.map((card) => (
              <li key={card.id}>
                <span className="removed-name">
                  {card.name}<small>{`effacé pour de bon ${onDay(card.removed!.ends)}`}</small>
                  {left.has(card.id) && <small className="card-due">Des changements faits ici ne sont pas encore en ligne. Ils partiront si vous le reprenez.</small>}
                </span>
                <button type="button" className="button" disabled={isLost} onClick={() => act(() => online.takeBack(card.id))}>Reprendre</button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {storage && storage.used > 0 && <p className="note is-quiet">{`Place des fichiers : ${sizeText(storage.used)} sur ${sizeText(storage.limit)}.`}</p>}

      {asked?.what === 'links' && <Suspense><LinksDialog online={online} id={asked.card.id} project={asked.project} onClose={() => setAsked(null)} /></Suspense>}
      {asked?.what === 'undo' && (
        <UndoDialog
          name={asked.card.name} opened={asked.opened} onClose={() => setAsked(null)}
          onUndo={() => { setAsked(null); act(() => online.undo(asked.card.id, asked.opened.version)) }}
        />
      )}
      {asked?.what === 'rename' && (
        <NameDialog
          title="Renommer le projet" label="Nom du projet" name={asked.card.name} onClose={() => setAsked(null)}
          onName={(name) => {
            act(() => online.change(asked.card.id, { name }))
            return null
          }}
        />
      )}
      {asked?.what === 'remove' && (
        <Dialog title={typeset(`Supprimer « ${asked.card.name} » ?`)} onClose={() => setAsked(null)}>
          <p>{typeset("Ses liens ne s'ouvriront plus. Vous pourrez le reprendre pendant 30 jours, dans « Supprimés récemment ».")}</p>
          <div className="dialog-buttons">
            <button type="button" className="button" onClick={() => setAsked(null)}>Garder</button>
            <button type="button" className="button is-main" onClick={() => { setAsked(null); act(() => online.remove(asked.card.id)) }}>Supprimer</button>
          </div>
        </Dialog>
      )}
    </section>
  )
}

/** The server makes the file while it is sent, so the browser saves it without going through the page. */
async function download(online: Online, id: Id) {
  // The browser would save a refusal as a file, without a word: what would stop it is asked first.
  await online.client.ask('GET /api/projects/:id', { at: { id } })
  const link = document.createElement('a')
  link.href = addressOf('GET /api/projects/:id/copy', { id })
  link.download = ''
  link.click()
}

interface OnlineCardProps {
  online: Online
  card: ProjectCard
  isHere: boolean
  /** What is not online yet, if anything. */
  due: string | null
  isLost: boolean
  actions: React.ComponentProps<typeof Menu>['actions']
  onOpen(): void
}

function OnlineCard({ online, card, isHere, due, isLost, actions, onOpen }: OnlineCardProps) {
  const [project, setProject] = useState<Project | null>(null)
  useEffect(() => { if (isHere) void online.picture(card.id).then(setProject) }, [online, card.id, card.changed, isHere])
  const isOut = isLost && !isHere
  const isEmpty = project !== null && Object.keys(project.elements).length === 0
  const word = isOut ? 'Connexion nécessaire' : !isHere ? 'Pas encore ouvert ici' : isEmpty ? 'À dessiner' : null
  return (
    <li className="card">
      <div className="card-plan">{word ? <small>{word}</small> : <PlanPicture project={project} />}</div>
      <div className="card-foot">
        <button type="button" className="card-open" disabled={isOut} onClick={onOpen}>
          <span className="card-name">{card.name}</span>
          <small>{`modifié ${onDay(card.changed)}`}</small>
          {due && <small className="card-due">{typeset(due)}</small>}
        </button>
        {actions.length > 0 && <Menu label={`Actions sur ${card.name}`} actions={actions} />}
      </div>
    </li>
  )
}
