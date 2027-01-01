import { useEffect, useState } from 'react'
import type { Project } from '../../core/types'
import type { StoredFile } from '../../online/types'
import { typeset } from '../number'
import { useTask } from '../online/use-task'
import { sizeText } from '../online/size'
import { Dialog } from '../parts/dialog'
import { useStore } from '../store'
import { isOriginal, type OnlineFiles } from './online-files'

interface OnlineNotesProps {
  online: OnlineFiles
  sheets: Project['sheets']
}

/** Under the list: what is still on its way to the server, and what no longer serves there. */
export function OnlineNotes({ online, sheets }: OnlineNotesProps) {
  const { share, refusal } = useStore(online.state, (state) => state)
  const [unused, setUnused] = useState<readonly StoredFile[]>([])
  const [isAsked, setIsAsked] = useState(false)
  const { run, isBusy, refusal: failure } = useTask()

  useEffect(() => {
    let isOver = false
    // Without a connection there is nothing to say of it.
    online.unused(sheets).then((found) => { if (!isOver) setUnused(found) }, () => undefined)
    return () => { isOver = true }
  }, [online, sheets])

  const size = sizeText(unused.reduce((sum, file) => sum + file.size, 0))
  // The pictures that the app made of them go with them, without being named.
  const originals = unused.filter(isOriginal)
  const many = originals.length > 1
  return (
    <div className="sheets-online">
      {share !== null && <p className="note is-quiet" role="status">{typeset(`Envoi des images en ligne, ${Math.round(share * 100)} %`)}</p>}
      {refusal && (
        <>
          <p className="refusal" role="alert">{typeset(`Des images ne sont que sur cet appareil. ${refusal}`)}</p>
          <button type="button" className="link" onClick={() => void online.complete(sheets)}>Réessayer</button>
        </>
      )}
      {originals.length > 0 && <button type="button" className="link" onClick={() => setIsAsked(true)}>{typeset(`${originals.length} ${many ? 'fichiers ne servent' : 'fichier ne sert'} plus, ${size}`)}</button>}
      {isAsked && (
        <Dialog title={many ? 'Effacer ces fichiers ?' : 'Effacer ce fichier ?'} onClose={isBusy ? undefined : () => setIsAsked(false)}>
          <p>Aucune feuille du projet {many ? 'ne les' : 'ne le'} montre plus. Si vous reprenez une version d'avant, ses feuilles reviendront sans leur image.</p>
          <ul className="rows is-plain sheets-unused">{originals.map(({ id, name, size: one }) => <li key={id}><span>{name}</span><span className="figure">{sizeText(one)}</span></li>)}</ul>
          {failure}
          <div className="dialog-buttons">
            <button type="button" className="button" disabled={isBusy} onClick={() => setIsAsked(false)}>Garder</button>
            <button
              type="button" className="button is-main" disabled={isBusy} onClick={() => void run(() => online.remove(unused)).then((isDone) => {
                if (!isDone) return
                setUnused([])
                setIsAsked(false)
              })}
            >
              Effacer
            </button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
