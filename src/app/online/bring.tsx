import { useState } from 'react'
import type { Kept } from '../keep'
import { Dialog } from '../parts/dialog'
import { nameOf } from '../projects/actions'
import { useTask } from './use-task'

interface BringDialogProps {
  /** Done once everything of the project arrived. */
  bring(kept: Kept): Promise<unknown>
  /** Those of this device alone. */
  projects: readonly Kept[]
  /** It is online now: the one of this device has to leave the list. */
  onBrought(kept: Kept): void
  onClose(): void
}

/** Asks which projects of this device go online. Each one is a decision of its own, and nothing leaves without a touch. */
export function BringDialog({ bring, projects, onBrought, onClose }: BringDialogProps) {
  const [bringing, setBringing] = useState<string | null>(null)
  const [done, setDone] = useState<ReadonlyMap<string, string>>(new Map())
  const { run, refusal } = useTask()
  // They leave the list of this device one by one, but stay here to say that it went well.
  const [all] = useState(projects)

  async function send(kept: Kept) {
    setBringing(kept.id)
    const isDone = await run(() => bring(kept))
    setBringing(null)
    if (!isDone) return
    setDone((before) => new Map(before).set(kept.id, nameOf(kept)))
    onBrought(kept)
  }

  return (
    <Dialog title={all.length === 1 ? 'Mettre ce projet en ligne ?' : 'Mettre vos projets en ligne ?'} onClose={bringing === null ? onClose : undefined}>
      <p>En ligne, un projet s'ouvre sur tous vos appareils et ne dépend plus de celui-ci. Vous seul y avez accès.{all.length > 1 && " Les autres restent ici, comme aujourd'hui."}</p>
      <ul className="rows is-plain account-rows">
        {all.map((kept) => (
          <li key={kept.id}>
            <span>{nameOf(kept)}</span>
            {done.has(kept.id)
              ? <span className="figure">en ligne</span>
              : <button type="button" className="button" aria-label={`Mettre en ligne ${nameOf(kept)}`} disabled={bringing !== null} onClick={() => void send(kept)}>{bringing === kept.id ? 'Envoi…' : 'Mettre en ligne'}</button>}
          </li>
        ))}
      </ul>
      {refusal}
      <div className="dialog-buttons"><button type="button" className={`button${done.size > 0 ? ' is-main' : ''}`} disabled={bringing !== null} onClick={onClose}>{done.size > 0 ? 'Terminé' : 'Plus tard'}</button></div>
    </Dialog>
  )
}
