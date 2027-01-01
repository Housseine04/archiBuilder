import { useEffect, useState } from 'react'
import type { Id, Project } from '../../core/types'
import { typeset } from '../number'
import { useTask } from '../online/use-task'
import type { OnlineFiles } from './online-files'

interface InterruptedProps {
  online: OnlineFiles
  sheets: Project['sheets']
  /** Chosen again, they go on where they stopped. */
  onResume(files: File[]): void
}

/** What was on its way when the page was closed. Its sheets are not in the project yet, and nobody else would say so. */
export function Interrupted({ online, sheets, onResume }: InterruptedProps) {
  const [all, setAll] = useState<ReadonlyArray<{ id: Id; file: File }>>([])
  const { run, isBusy, refusal } = useTask()
  useEffect(() => {
    let isOver = false
    // Without a connection there is nothing to go on with.
    online.interrupted(sheets).then((found) => { if (!isOver) setAll(found) }, () => undefined)
    return () => { isOver = true }
  }, [online, sheets])

  if (all.length === 0) return null
  const isOne = all.length === 1
  const names = all.map(({ file }) => `« ${file.name} »`).join(', ')
  return (
    <div className="sheets-interrupted">
      <p className="incomplete" role="status">{typeset(`${names} : l'envoi s'est arrêté avant la fin. ${isOne ? "Ce fichier n'est pas encore" : 'Ces fichiers ne sont pas encore'} dans les feuilles du projet.`)}</p>
      <div className="button-pair">
        <button type="button" className="button" disabled={isBusy} onClick={() => onResume(all.map(({ file }) => file))}>Reprendre</button>
        <button type="button" className="button" disabled={isBusy} onClick={() => void run(() => online.remove(all)).then((isDone) => { if (isDone) setAll([]) })}>Abandonner</button>
      </div>
      {refusal}
    </div>
  )
}
