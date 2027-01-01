import { useState } from 'react'
import type { Online } from '../../online/online'
import type { Id } from '../../core/types'
import { Dialog } from '../parts/dialog'
import { Switch } from '../parts/switch'
import type { Gate } from '../reading/gate'
import { gone, useTask } from './use-task'

/** What goes on after one is out: changes that are not online yet, and the Claude accounts that were let in. */
export interface Leaving {
  waiting: number
  claude: readonly Id[]
}

export async function leavingNow(online: Online, gate: Gate): Promise<Leaving> {
  await gate.refresh()
  return { waiting: await online.countWaiting(), claude: gate.state.get().account?.connections.map(({ id }) => id) ?? [] }
}

/** Claude first: nobody can take it away once signed out. */
export async function signOut(online: Online, gate: Gate, claude: readonly Id[]): Promise<void> {
  for (const connection of claude) await gone(gate.disconnect(connection))
  await online.signOut()
}

interface SignOutProps extends Leaving {
  online: Online
  gate: Gate
  onBack(): void
  onDone(): void
}

export function SignOut({ online, gate, waiting, claude, onBack, onDone }: SignOutProps) {
  const [isClaudeOut, setIsClaudeOut] = useState(false)
  const { run, isBusy, refusal } = useTask()
  const isOne = claude.length === 1
  const leave = () => run(() => signOut(online, gate, isClaudeOut ? claude : [])).then((isDone) => { if (isDone) onDone() })
  return (
    <Dialog title="Se déconnecter ?" onClose={onBack}>
      <p>Vos projets en ligne quitteront cet appareil et vous attendront à la prochaine connexion. Ceux de cet appareil y restent.</p>
      {waiting > 0 && <p className="incomplete">{waiting === 1 ? "Un changement n'est pas encore en ligne et sera perdu." : `${waiting} changements ne sont pas encore en ligne et seront perdus.`}</p>}
      {claude.length > 0 && (
        <>
          <p>{isOne ? 'Votre compte Claude reste relié : il peut encore lire vos projets en ligne et y proposer des changements.' : `Vos ${claude.length} comptes Claude restent reliés : ils peuvent encore lire vos projets en ligne et y proposer des changements.`}</p>
          <Switch label={isOne ? 'Le retirer aussi' : 'Les retirer aussi'} isOn={isClaudeOut} onChange={setIsClaudeOut} />
        </>
      )}
      {refusal}
      <div className="dialog-buttons">
        <button type="button" className="button" onClick={onBack}>Annuler</button>
        <button type="button" className="button is-main" disabled={isBusy} onClick={() => void leave()}>Se déconnecter</button>
      </div>
    </Dialog>
  )
}
