import { useEffect, useState } from 'react'
import type { Entrance as Asked } from '../../reading/exchange'
import { typeset } from '../number'
import { useTask } from '../online/use-task'
import { Dialog } from '../parts/dialog'
import type { Ask } from './gate'

const MARK = '#claude='

/** What Claude asked when it sent the architect here, or null. */
export function entranceIn(hash: string): string | null {
  if (!hash.startsWith(MARK)) return null
  try {
    return decodeURIComponent(hash.slice(MARK.length))
  } catch {
    return null
  }
}

interface EntranceProps {
  /** From `entranceIn`. */
  query: string
  ask: Ask
  onClose(): void
  /** Goes back to Claude. */
  go?(address: string): void
}

/** Claude asks to come in: who it is, what it will be able to do, and the answer of the architect, who is signed in. */
export function Entrance({ query, ask, onClose, go = (address) => location.assign(address) }: EntranceProps) {
  const [asked, setAsked] = useState<Asked | null>(null)
  const { run, refusal, isBusy } = useTask()
  useEffect(() => { void run(async () => setAsked(await ask('POST /api/claude/entrance', { at: {}, body: { query } }))) }, [query])
  if (!asked) {
    return (
      <Dialog title="Relier Claude" onClose={onClose}>
        {refusal ?? <p role="status">Vérification de la demande</p>}
        <div className="dialog-buttons"><button type="button" className="button" onClick={onClose}>Fermer</button></div>
      </Dialog>
    )
  }
  return (
    <Dialog title={typeset(`Autoriser « ${asked.name} » ?`)} onClose={onClose}>
      <p>{typeset(`La demande vient de ${asked.isLocal ? 'cet ordinateur' : asked.host}. N'acceptez que si vous venez d'ajouter archiBuilder dans votre compte Claude.`)}</p>
      {asked.site && <p className="incomplete">{typeset(`Ce programme se présente depuis ${asked.site}, qui n'est pas une adresse de Claude. Refusez si vous ne la connaissez pas.`)}</p>}
      <ul className="claude-rights">
        <li>{typeset('Il pourra lire les feuilles et proposer des changements, seulement dans un projet pour lequel vous lui donnez une ligne.')}</li>
        <li>{typeset('Il ne pourra ni accepter à votre place, ni supprimer ou partager un projet.')}</li>
        <li>Vous pourrez le retirer à tout moment.</li>
      </ul>
      {refusal}
      <div className="dialog-buttons">
        <button type="button" className="button" onClick={onClose}>Refuser</button>
        <button type="button" className="button is-main" disabled={isBusy} onClick={() => void run(async () => go((await ask('POST /api/claude/entrance/yes', { at: {}, body: { query } })).to))}>Autoriser</button>
      </div>
    </Dialog>
  )
}
