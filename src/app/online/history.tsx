import { useEffect, useState } from 'react'
import type { Version } from '../../core/session'
import type { Project } from '../../core/types'
import type { Line } from '../../online/line'
import type { Operation, Step } from '../../online/types'
import { useWorkshop } from '../context'
import { typeset } from '../number'
import { Icon } from '../parts/icons'
import { useRefusal } from '../parts/refusal'
import { troubleOfProject } from '../projects/trouble'
import { useStore } from '../store'
import { sizeText } from './size'
import { useTask } from './use-task'
import { VersionView } from './version-view'
import { onDay } from './when'

/** The steps that the server gives at once. */
const PAGE = 100

/** Older steps read once, with those that the line keeps up to date. */
export const allSteps = (older: readonly Step[], recent: readonly Step[]): Step[] =>
  [...new Map([...older, ...recent].map((step) => [step.id, step])).values()].sort((a, b) => a.at - b.at)

/** Everything that was done in an online project, and the states that were kept under a name. */
export function HistoryPanel() {
  const { line } = useWorkshop()
  return line && <History line={line} />
}

function History({ line }: { line: Line }) {
  const { online } = useWorkshop()
  const { versions, steps, end } = useStore(line.state, (state) => state)
  const isLost = useStore(online.connection.state, (state) => state.isLost)
  const card = useStore(online.state, ({ cards }) => cards.find(({ id }) => id === line.id))
  const storage = useStore(online.state, (state) => state.storage)
  const [older, setOlder] = useState<{ steps: Step[]; hasMore: boolean }>({ steps: [], hasMore: steps.length >= PAGE })
  const [name, setName] = useState('')
  const [seen, setSeen] = useState<{ version: Version; project: Project } | null>(null)
  const { tell, refusal } = useRefusal()
  const [looking, reading] = [useTask(), useTask()]
  const isStill = isLost || end !== null
  // The room that its files take may have changed since the list of the projects was read.
  useEffect(() => { void online.refresh().catch(() => undefined) }, [online])
  const change = (operation: Operation) => tell(line.change(operation))

  const look = (version: Version) => looking.run(async () => {
    const { project } = await online.client.ask('GET /api/projects/:id/versions/:version', { at: { id: line.id, version: version.id } })
    if (troubleOfProject(project)) return looking.tell('Cette version ne peut pas être montrée ici.')
    setSeen({ version, project: { ...project, name: version.name } })
  })

  const readOlder = () => reading.run(async () => {
    // Changed since, a step of long ago may be among the recent ones: the last page has no hole.
    const before = (older.steps[0] ?? steps.at(-PAGE) ?? steps[0])!.id
    const found = await online.client.ask('GET /api/projects/:id/steps', { at: { id: line.id }, query: { before } })
    setOlder({ steps: [...found.steps, ...older.steps], hasMore: found.hasOlder })
  })

  return (
    <div className="history-panel">
      {seen && (
        <VersionView project={seen.project} onClose={() => setSeen(null)}>
          <button type="button" className="button" disabled={isStill} onClick={() => { change({ do: 'restore', version: seen.version.id }); setSeen(null) }}>Reprendre</button>
          <button type="button" className="icon-button" aria-label="Fermer la version" onClick={() => setSeen(null)}><Icon name="close" /></button>
        </VersionView>
      )}
      <h3>Versions</h3>
      {versions.length > 0 && (
        <ul className="rows is-plain account-rows">
          {versions.toReversed().map((version) => (
            <li key={version.id}>
              <span>{typeset(version.name)}<small>{onDay(version.at)}</small></span>
              <button type="button" className="button" aria-label={`Voir ${version.name}`} disabled={isLost || looking.isBusy} onClick={() => void look(version)}>Voir</button>
              <button type="button" className="button" aria-label={`Reprendre ${version.name}`} disabled={isStill} onClick={() => change({ do: 'restore', version: version.id })}>Reprendre</button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="inline-form" autoComplete="off" onSubmit={(event) => {
          event.preventDefault()
          if (!name.trim()) return
          change({ do: 'save', name: name.trim() })
          setName('')
        }}
      >
        <input type="text" aria-label="Nom de la version" placeholder="Nom de la version" value={name} disabled={isStill} onChange={(event) => setName(event.target.value)} />
        <button type="submit" className="button is-main" disabled={isStill || name.trim() === ''}>Garder</button>
      </form>
      <p className="note is-quiet">Le projet tel qu'il est maintenant. Reprendre une version est une étape de plus, qui peut être annulée.</p>
      {refusal}
      {looking.refusal}

      <h3>Étapes</h3>
      {steps.length === 0 && <p className="note is-quiet">Rien n'a encore été changé.</p>}
      <ol className="rows is-plain account-rows">
        {allSteps(older.steps, steps).toReversed().map(({ id, label, author, at, undone }) => (
          <li key={id} className={undone ? 'is-undone' : undefined}>
            <span>{typeset(label)}<small>{[...(author === 'claude' ? ['Claude'] : []), onDay(at), ...(undone ? ['annulée'] : [])].join(' · ')}</small></span>
            {!undone && <button type="button" className="button" aria-label={`Annuler ${label}`} disabled={isStill} onClick={() => change({ do: 'cancel', step: id })}>Annuler</button>}
          </li>
        ))}
      </ol>
      {older.hasMore && <button type="button" className="link" disabled={isLost || reading.isBusy} onClick={() => void readOlder()}>Étapes plus anciennes</button>}
      {reading.refusal}

      {card && storage && (
        <>
          <h3>Place des fichiers</h3>
          <p className="note">{`${sizeText(card.used)} pour ce projet, ${sizeText(storage.used)} en tout sur ${sizeText(storage.limit)}.`}</p>
        </>
      )}
    </div>
  )
}
