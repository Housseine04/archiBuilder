import { useState } from 'react'
import { storeysOf } from '../../core/storeys'
import type { Id, Project } from '../../core/types'
import { isPerson } from '../../library/people'
import { linkAddress } from '../../online/address'
import type { Online } from '../../online/online'
import type { Api, Link, NewLink, Shows } from '../../online/types'
import { useDesk, useWorkshop } from '../context'
import { typeset } from '../number'
import { Dialog } from '../parts/dialog'
import { Switch } from '../parts/switch'
import { SendAddress } from './send-address'
import { gone, useTask } from './use-task'
import { onDay, until } from './when'

interface LinksDialogProps {
  online: Online
  /** One that is online, under the identifier that it has there. */
  id: Id
  project: Project
  onClose(): void
}

type Parts = Omit<Shows, 'storeys'>

/** What can be left out, in the order of the screen. */
const PARTS: ReadonlyArray<readonly [keyof Parts, string]> = [
  ['rooms', 'Noms des pièces'], ['finishes', 'Finitions'], ['furniture', 'Mobilier'], ['people', 'Personnes'], ['sections', 'Coupes'], ['elevations', 'Façades'], ['views', 'Vues enregistrées'],
  ['surroundings', 'Alentours'],
]
/** As the architect sees the project at first: without people. The surroundings say where the building is, so that showing them is a choice. */
const AT_FIRST: Parts = { rooms: true, finishes: true, furniture: true, people: false, sections: true, elevations: true, views: true, surroundings: false }

/** What can be chosen. People and surroundings that the project does not have are not asked about. */
export const partsOf = ({ elements, settings }: Project) => PARTS.filter(([part]) =>
  (part === 'people' ? Object.values(elements).some((element) => element.type === 'item' && isPerson(element.model)) : part !== 'surroundings' || settings.around !== undefined))

type Ordered = Api['POST /api/projects/:id/links']['takes']
type Shown = { is: 'list' } | { is: 'new' } | { is: 'made'; made: NewLink } | { is: 'removing'; link: Link }

/** Those of the project that is open. */
export function OpenLinks({ onClose }: { onClose(): void }) {
  const { online, line } = useWorkshop()
  const project = useDesk((state) => state.project)
  return line && <LinksDialog online={online} id={line.id} project={project} onClose={onClose} />
}

/** The links of a project: what each of them shows, until when, and the way to end it. */
export function LinksDialog({ online, id, project, onClose }: LinksDialogProps) {
  const { ask } = online.client
  const [links, setLinks] = useState<Link[] | null>(null)
  const [shown, setShown] = useState<Shown>({ is: 'list' })
  const { run, useReading, isBusy, refusal } = useTask()

  const read = async () => setLinks((await ask('GET /api/projects/:id/links', { at: { id } })).links)
  useReading(online, read)
  const list = () => {
    setShown({ is: 'list' })
    void run(read)
  }

  if (shown.is === 'made') {
    const { link, token } = shown.made
    const address = linkAddress(token, location.href)
    return (
      <Dialog title={typeset(`Lien « ${link.title} »`)} onClose={list}>
        <p>Cette adresse ne sera plus montrée. Qui la reçoit peut regarder le projet, sans compte et sans rien changer.</p>
        <SendAddress address={address} title={link.title} />
        <div className="dialog-buttons">
          <a className="button" href={address} target="_blank" rel="noreferrer">Voir comme le client</a>
          <button type="button" className="button" onClick={list}>Terminé</button>
        </div>
      </Dialog>
    )
  }

  if (shown.is === 'removing') {
    const { link } = shown
    return (
      <Dialog title={typeset(`Retirer le lien « ${link.title} » ?`)} onClose={() => setShown({ is: 'list' })}>
        <p>Qui l'a reçu ne pourra plus ouvrir le projet.</p>
        {refusal}
        <div className="dialog-buttons">
          <button type="button" className="button" onClick={() => setShown({ is: 'list' })}>Garder</button>
          <button type="button" className="button is-main" disabled={isBusy} onClick={() => void run(() => gone(ask('DELETE /api/projects/:id/links/:link', { at: { id, link: link.id } }))).then((isDone) => { if (isDone) list() })}>Retirer</button>
        </div>
      </Dialog>
    )
  }

  if (shown.is === 'new') {
    return (
      <NewLinkForm
        project={project} isBusy={isBusy} refusal={refusal} onClose={list}
        onMake={(body) => void run(async () => setShown({ is: 'made', made: await ask('POST /api/projects/:id/links', { at: { id }, body }) }))}
      />
    )
  }

  return (
    <Dialog title="Liens pour vos clients" onClose={onClose}>
      {links?.length === 0 && <p>Un lien ouvre le projet sur un téléphone, une tablette ou un ordinateur. Vous choisissez ce qu'il montre et vous le retirez quand vous voulez.</p>}
      {links && links.length > 0 && (
        <ul className="rows is-plain account-rows">
          {links.map((link) => (
            <li key={link.id}>
              <span>{link.title}<small>{seenIn(link.shows, project)}</small><small>{`créé ${onDay(link.created)}, ${endText(link.ends)}`}</small></span>
              <button type="button" className="button" aria-label={`Retirer le lien ${link.title}`} onClick={() => setShown({ is: 'removing', link })}>Retirer</button>
            </li>
          ))}
        </ul>
      )}
      {refusal}
      <div className="dialog-buttons">
        <button type="button" className="button" onClick={onClose}>Fermer</button>
        <button type="button" className="button is-main" disabled={links === null} onClick={() => setShown({ is: 'new' })}>Créer un lien</button>
      </div>
    </Dialog>
  )
}

interface NewLinkFormProps {
  project: Project
  isBusy: boolean
  refusal: React.ReactNode
  onMake(link: Ordered): void
  onClose(): void
}

function NewLinkForm({ project, isBusy, refusal, onMake, onClose }: NewLinkFormProps) {
  const [title, setTitle] = useState(project.name)
  const [day, setDay] = useState('')
  const [hidden, setHidden] = useState<ReadonlySet<Id>>(new Set())
  const [parts, setParts] = useState(AT_FIRST)
  /** Kept for a second attempt, so that an answer that was lost does not leave a link that nobody knows. */
  const [id] = useState(() => crypto.randomUUID())
  const storeys = storeysOf(project)
  const seen = storeys.filter(({ id }) => !hidden.has(id)).map(({ id }) => id)

  function toggle(id: Id) {
    const next = new Set(hidden)
    if (!next.delete(id)) next.add(id)
    setHidden(next)
  }

  return (
    <Dialog title="Créer un lien" isWide onClose={onClose}>
      <form
        className="stack new-link" autoComplete="off" onSubmit={(event) => {
          event.preventDefault()
          // Without a choice, a storey added later is shown as well.
          onMake({ id, title: title.trim(), shows: { ...parts, storeys: hidden.size === 0 ? null : seen }, ends: day ? new Date(`${day}T23:59:59`).getTime() : null })
        }}
      >
        <div className="settings-columns">
          <section>
            <label className="tall-field"><span>Titre que le client verra</span><input className="wide-input" type="text" required maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
            <label className="field"><span>Dernier jour<small>Sans date, le lien reste ouvert.</small></span><input type="date" value={day} min={today()} onChange={(event) => setDay(event.target.value)} /></label>
            {storeys.length > 1 && <h3>Étages montrés</h3>}
            {storeys.length > 1 && storeys.map(({ id, name }) => <Switch key={id} label={name} isOn={!hidden.has(id)} onChange={() => toggle(id)} />)}
          </section>
          <section>
            <h3>Ce que le client verra</h3>
            {partsOf(project).map(([part, label]) => <Switch key={part} label={label} isOn={parts[part]} onChange={(isOn) => setParts({ ...parts, [part]: isOn })} />)}
            {parts.surroundings && <p className="note is-quiet">Les alentours montrent où se trouve le bâtiment.</p>}
          </section>
        </div>
        <p className="note is-quiet">{typeset("Jamais montrés : vos feuilles d'origine, vos questions, vos notes, l'historique, l'adresse écrite du projet et le nom du client.")}</p>
        {refusal}
        <div className="dialog-buttons">
          <button type="button" className="button" onClick={onClose}>Annuler</button>
          <button type="submit" className="button is-main" disabled={isBusy || title.trim() === '' || (storeys.length > 0 && seen.length === 0)}>Créer</button>
        </div>
      </form>
    </Dialog>
  )
}

const today = () => {
  const now = new Date()
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, '0')).join('-')
}

const endText = (ends: number | null) => (ends === null ? 'sans date de fin' : ends < Date.now() ? `terminé ${onDay(ends)}` : `ouvert ${until(ends)}`)

/** "RDC, R+1, mobilier, coupes" */
export function seenIn(shows: Shows, project: Project): string {
  const storeys = shows.storeys?.flatMap((id) => project.storeys[id]?.name ?? [])
  const parts = PARTS.filter(([part]) => shows[part]).map(([, label]) => label.toLowerCase())
  return [storeys ? storeys.join(', ') || 'Aucun étage' : 'Tous les étages', ...parts].join(', ')
}
