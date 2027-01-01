import { useEffect, useState } from 'react'
import { linkAddress } from '../../online/address'
import type { Online } from '../../online/online'
import type { Link, NewLink, Shows } from '../../online/types'
import type { Id, Project } from '../../core/types'
import { typeset } from '../number'
import { Dialog } from '../parts/dialog'
import { Switch } from '../parts/switch'
import { SendAddress } from './send-address'
import { useTask } from './use-task'
import { onDay, until } from './when'

interface LinksDialogProps {
  online: Online
  /** One that is online, under the identifier that it has there. */
  id: Id
  project: Project
  onClose(): void
}

/** Names of what can be left out, in the order of the screen. */
const PARTS = [
  ['furniture', 'Mobilier'], ['rooms', 'Noms des pièces'], ['sections', 'Coupes'], ['elevations', 'Façades'], ['views', 'Vues enregistrées'],
] as const

type Shown = { is: 'list' } | { is: 'new' } | { is: 'made'; made: NewLink } | { is: 'removing'; link: Link }

/** The links of a project: what each of them shows, until when, and the way to end it. */
export function LinksDialog({ online: { client: { ask } }, id, project, onClose }: LinksDialogProps) {
  const [links, setLinks] = useState<Link[] | null>(null)
  const [shown, setShown] = useState<Shown>({ is: 'list' })
  const { run, isBusy, refusal } = useTask()
  const storeys = Object.values(project.storeys).sort((a, b) => a.order - b.order)

  const read = async () => setLinks((await ask('GET /api/projects/:id/links', { at: { id } })).links)
  useEffect(() => { void run(read) }, [])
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
          <button type="button" className="button is-main" disabled={isBusy} onClick={() => void run(() => ask('DELETE /api/projects/:id/links/:link', { at: { id, link: link.id } })).then((isDone) => { if (isDone) list() })}>Retirer</button>
        </div>
      </Dialog>
    )
  }

  if (shown.is === 'new') {
    return (
      <NewLinkForm
        name={project.name} storeys={storeys} isBusy={isBusy} refusal={refusal} onClose={() => setShown({ is: 'list' })}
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
  name: string
  storeys: ReadonlyArray<{ id: Id; name: string }>
  isBusy: boolean
  refusal: React.ReactNode
  onMake(link: { title: string; shows: Shows; ends: number | null }): void
  onClose(): void
}

function NewLinkForm({ name, storeys, isBusy, refusal, onMake, onClose }: NewLinkFormProps) {
  const [title, setTitle] = useState(name)
  const [day, setDay] = useState('')
  const [hidden, setHidden] = useState<ReadonlySet<Id>>(new Set())
  const [parts, setParts] = useState<Omit<Shows, 'storeys'>>({ furniture: true, rooms: true, sections: true, elevations: true, views: true })
  const seen = storeys.filter(({ id }) => !hidden.has(id)).map(({ id }) => id)

  function toggle(id: Id) {
    const next = new Set(hidden)
    if (!next.delete(id)) next.add(id)
    setHidden(next)
  }

  return (
    <Dialog title="Créer un lien" onClose={onClose}>
      <form
        className="stack" autoComplete="off" onSubmit={(event) => {
          event.preventDefault()
          // Without a choice, a storey added later is shown as well.
          onMake({ title: title.trim(), shows: { ...parts, storeys: hidden.size === 0 ? null : seen }, ends: day ? new Date(`${day}T23:59:59`).getTime() : null })
        }}
      >
        <label className="tall-field"><span>Titre que le client verra</span><input className="wide-input" type="text" required maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
        <h3>Ce que le client verra</h3>
        <div>
          {storeys.length > 1 && storeys.map(({ id, name }) => <Switch key={id} label={name} isOn={!hidden.has(id)} onChange={() => toggle(id)} />)}
          {PARTS.map(([part, label]) => <Switch key={part} label={label} isOn={parts[part]} onChange={(isOn) => setParts({ ...parts, [part]: isOn })} />)}
        </div>
        <p className="note is-quiet">{typeset("Jamais montrés : vos feuilles d'origine, vos questions, vos notes, l'historique, l'adresse du projet et le nom du client.")}</p>
        <label className="field"><span>Dernier jour<small>Sans date, le lien reste ouvert.</small></span><input type="date" value={day} min={today()} onChange={(event) => setDay(event.target.value)} /></label>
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
