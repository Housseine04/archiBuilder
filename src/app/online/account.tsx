import { useEffect, useState } from 'react'
import { invitationAddress } from '../../online/address'
import type { Online } from '../../online/online'
import type { Device, Invitation, SignedIn } from '../../online/types'
import { typeset } from '../number'
import { Dialog } from '../parts/dialog'
import { useStore } from '../store'
import { RecoveryCodes } from './codes'
import { SendAddress } from './send-address'
import { useTask } from './use-task'
import { onDay, until } from './when'

/** Below this number of codes, one is reminded to make new ones. */
const FEW = 3

type Shown =
  | { is: 'list' }
  | { is: 'codes'; codes: string[] }
  | { is: 'invitation' | 'handover'; invitation: Invitation }
  | { is: 'asking'; to: 'hand-over' | 'sign-out'; waiting: number }
  | { is: 'removing'; device: Device }

/** The devices and sessions of the account, the recovery codes, and the ways out. */
export function AccountDialog({ online, onClose }: { online: Online; onClose(): void }) {
  const { client: { ask }, account } = online
  const me = useStore(account.state, (state) => state.me)
  const [known, setKnown] = useState<{ devices: Device[]; sessions: SignedIn[] } | null>(null)
  const [shown, setShown] = useState<Shown>({ is: 'list' })
  const { run, isBusy, refusal } = useTask()

  const read = async () => setKnown(await ask('GET /api/devices'))
  useEffect(() => { void run(read) }, [])
  // Removing this very device ends its session.
  useEffect(() => { if (me?.isSignedIn === false) onClose() }, [me])
  const list = () => {
    setShown({ is: 'list' })
    void run(read)
  }

  const invite = (is: 'invitation' | 'handover') => run(async () => {
    const invitation = await account.confirmed(() => ask(is === 'handover' ? 'POST /api/handover' : 'POST /api/devices/invitation'))
    setShown({ is, invitation })
  })

  if (shown.is === 'codes') return <Dialog title="Vos nouveaux codes de secours"><p>Les anciens ne servent plus.</p><RecoveryCodes codes={shown.codes} onDone={list} /></Dialog>

  if (shown.is === 'invitation' || shown.is === 'handover') {
    const { invitation: { code, ends } } = shown
    const isHandover = shown.is === 'handover'
    return (
      <Dialog title={isHandover ? "Transmettre l'app" : 'Ajouter un appareil'} onClose={list}>
        <p>{typeset(isHandover ? "Envoyez cette adresse au nouvel architecte. Dès qu'il l'aura ouverte et enregistré son appareil, les vôtres n'auront plus accès." : "Ouvrez cette adresse sur l'autre appareil, ou tapez-y ce code après avoir touché « J'ai un code d'invitation ».")}</p>
        <p className="invitation-code">{code}</p>
        <SendAddress address={invitationAddress(code, location.href)} title="archiBuilder" />
        <p className="note is-quiet">Valable {until(ends)}, une seule fois.</p>
        {refusal}
        <div className="dialog-buttons">
          {isHandover && <button type="button" className="button" disabled={isBusy} onClick={() => void run(async () => { await ask('DELETE /api/handover'); setShown({ is: 'list' }) })}>Ne plus transmettre</button>}
          <button type="button" className="button" onClick={list}>Terminé</button>
        </div>
      </Dialog>
    )
  }

  if (shown.is === 'asking') {
    const { to, waiting } = shown
    return (
      <Dialog title={to === 'sign-out' ? 'Se déconnecter ?' : "Transmettre l'app ?"} onClose={list}>
        {to === 'sign-out' && <p>Vos projets en ligne quitteront cet appareil et vous attendront à la prochaine connexion. Ceux de cet appareil y restent.</p>}
        {to === 'sign-out' && waiting > 0 && <p className="incomplete">{waiting === 1 ? "Un changement n'est pas encore en ligne et sera perdu." : `${waiting} changements ne sont pas encore en ligne et seront perdus.`}</p>}
        {to === 'hand-over' && <p>Le nouvel architecte aura tous les projets en ligne. Vos appareils, vos codes, vos liens et la connexion à Claude seront retirés dès que son appareil sera enregistré.</p>}
        {refusal}
        <div className="dialog-buttons">
          <button type="button" className="button" onClick={list}>Annuler</button>
          {to === 'sign-out'
            ? <button type="button" className="button is-main" disabled={isBusy} onClick={() => void run(online.signOut).then((isDone) => { if (isDone) onClose() })}>Se déconnecter</button>
            : <button type="button" className="button is-main" disabled={isBusy} onClick={() => void invite('handover')}>Continuer</button>}
        </div>
      </Dialog>
    )
  }

  if (shown.is === 'removing') {
    const { device } = shown
    return (
      <Dialog title={typeset(`Retirer « ${device.name} » ?`)} onClose={list}>
        <p>Cet appareil n'ouvrira plus vos projets en ligne. Il faudra une invitation pour l'ajouter à nouveau.</p>
        {refusal}
        <div className="dialog-buttons">
          <button type="button" className="button" onClick={list}>Garder</button>
          <button type="button" className="button is-main" disabled={isBusy} onClick={() => void run(() => ask('DELETE /api/devices/:device', { at: { device: device.id } })).then((isDone) => { if (isDone) list() })}>Retirer</button>
        </div>
      </Dialog>
    )
  }

  const codesLeft = me?.isSignedIn ? me.codesLeft : 0
  const nameOf = (id: string | null) => known?.devices.find((device) => device.id === id)?.name ?? 'Code de secours'
  return (
    <Dialog title="Votre compte" onClose={onClose}>
      <h3>Appareils</h3>
      <ul className="rows is-plain account-rows">
        {known?.devices.map((device) => (
          <li key={device.id}>
            <span>{device.name}<small>{device.used === null ? `ajouté ${onDay(device.added)}` : `utilisé ${onDay(device.used)}`}</small></span>
            {known.devices.length > 1 && <button type="button" className="button" aria-label={`Retirer ${device.name}`} disabled={isBusy} onClick={() => setShown({ is: 'removing', device })}>Retirer</button>}
          </li>
        ))}
      </ul>
      <button type="button" className="link" disabled={isBusy} onClick={() => void invite('invitation')}>Ajouter un appareil</button>

      <h3>Connexions ouvertes</h3>
      <ul className="rows is-plain account-rows">
        {known?.sessions.map(({ id, device, since, seen, isThis }) => (
          <li key={id}>
            <span>{nameOf(device)}<small>{isThis ? `cet appareil, depuis ${onDay(since)}` : `vu ${onDay(seen)}`}</small></span>
            {!isThis && <button type="button" className="button" aria-label={`Retirer la connexion de ${nameOf(device)}`} disabled={isBusy} onClick={() => void run(async () => { await ask('DELETE /api/sessions/:session', { at: { session: id } }); await read() })}>Retirer</button>}
          </li>
        ))}
      </ul>

      <h3>Codes de secours<span className="figure">{codesLeft === 1 ? 'il en reste 1' : `il en reste ${codesLeft}`}</span></h3>
      {codesLeft < FEW && <p className="incomplete">Faites de nouveaux codes : sans eux, perdre vos appareils ferme votre compte.</p>}
      <button type="button" className="link" disabled={isBusy} onClick={() => void run(async () => setShown({ is: 'codes', codes: (await account.confirmed(() => ask('POST /api/codes'))).codes }))}>Faire de nouveaux codes</button>
      {refusal}
      <div className="dialog-buttons">
        <button type="button" className="button" disabled={isBusy} onClick={() => setShown({ is: 'asking', to: 'hand-over', waiting: 0 })}>Transmettre l'app</button>
        <button type="button" className="button" disabled={isBusy} onClick={() => void run(async () => setShown({ is: 'asking', to: 'sign-out', waiting: await online.countWaiting() }))}>Se déconnecter</button>
        <button type="button" className="button is-main" onClick={onClose}>Fermer</button>
      </div>
    </Dialog>
  )
}
