import { useState } from 'react'
import { Lost, reasonOf } from '../../online/api'
import type { Online } from '../../online/online'
import { deliver } from '../export/deliver'
import { typeset } from '../number'
import { Dialog } from '../parts/dialog'
import { recall, remember } from '../remembered'
import { useTask } from './use-task'

/** The recovery codes, on the only occasion when they can be read. */
export function RecoveryCodes({ codes, onDone }: { codes: readonly string[]; onDone(): void }) {
  const save = () => deliver([new File([`Codes de secours d'archiBuilder\nChaque code ne sert qu'une fois.\n\n${codes.join('\n')}\n`], 'archiBuilder - Codes de secours.txt', { type: 'text/plain' })])
  function keep() {
    remember('codes', null)
    onDone()
  }
  return (
    <section className="codes">
      <p>{typeset("Si vous perdez vos appareils, un de ces codes ouvre votre compte archiBuilder. Chacun ne sert qu'une fois. Ils ne seront plus montrés : imprimez-les ou enregistrez-les hors de cet appareil.")}</p>
      <ol>{codes.map((code) => <li key={code}>{code}</li>)}</ol>
      <div className="button-pair codes-actions">
        <button type="button" className="button" onClick={() => window.print()}>Imprimer</button>
        <button type="button" className="button" onClick={() => void save()}>Enregistrer</button>
      </div>
      <button type="button" className="button is-main codes-actions" onClick={keep}>Je les ai gardés</button>
    </section>
  )
}

interface NewCodesProps {
  online: Online
  title: string
  /** Why now. */
  why: string
  /** The word for keeping the codes that one has. */
  no: string
  onNo(): void
  /** Done, or put off. */
  onClose(): void
}

const PERHAPS = "Pas de connexion. Vos anciens codes ne servent peut-être déjà plus : refaites-en dès qu'elle sera revenue."

/** Makes ten recovery codes in the place of the former ones, once the architect said yes. */
export function NewCodes({ online: { client: { ask }, account }, title, why, no, onNo, onClose }: NewCodesProps) {
  const [codes, setCodes] = useState<string[] | null>(null)
  const { run, isBusy, tell, refusal } = useTask()

  const make = () => run(async () => {
    const before = recall('codes')
    remember('codes', 'unseen')
    try {
      setCodes((await account.confirmed(() => ask('POST /api/codes'))).codes)
    } catch (error) {
      if (!(error instanceof Lost)) remember('codes', before)
      tell(error instanceof Lost ? PERHAPS : reasonOf(error))
    }
  })

  if (codes) return <Dialog title="Vos nouveaux codes de secours"><p>Les anciens ne servent plus.</p><RecoveryCodes codes={codes} onDone={onClose} /></Dialog>
  return (
    <Dialog title={title} onClose={onClose}>
      <p>{typeset(why)}</p>
      <p>Les anciens codes ne serviront plus.</p>
      {refusal}
      <div className="dialog-buttons">
        <button type="button" className="button" disabled={isBusy} onClick={onNo}>{no}</button>
        <button type="button" className="button is-main" disabled={isBusy} onClick={() => void make()}>Faire de nouveaux codes</button>
      </div>
    </Dialog>
  )
}
