import { Suspense, useEffect, useState } from 'react'
import { invitationAddress } from '../../online/address'
import type { Online } from '../../online/online'
import type { Api, Invitation } from '../../online/types'
import { typeset } from '../number'
import { Dialog } from '../parts/dialog'
import { later } from '../parts/later'
import { createGate, type Ask } from '../reading/gate'
import { useStore } from '../store'
import { NewCodes } from './codes'
import { SendAddress } from './send-address'
import { gone, useTask } from './use-task'
import { onDay, until } from './when'

const ClaudeSetup = later(() => import('../reading/claude-setup').then((made) => made.ClaudeSetup))

/** Below this number of codes, one is reminded to make new ones. */
const FEW = 3

type Shown =
  | { is: 'list' | 'claude' }
  /** `after`: what was just removed, and may have been in other hands. */
  | { is: 'codes'; after: string | null }
  | { is: 'invitation' | 'handover'; invitation: Invitation }
  /** `waiting`: changes of this device that are not online yet. */
  | { is: 'handing-over' }
  | { is: 'signing-out'; waiting: number }
  | { is: 'removing'; what: 'device' | 'session'; id: string; name: string }

/** The devices and sessions of the account, the recovery codes, and the ways out. */
export function AccountDialog({ online, onClose }: { online: Online; onClose(): void }) {
  const { client: { ask }, account } = online
  const me = useStore(account.state, (state) => state.me)
  const [known, setKnown] = useState<Api['GET /api/devices']['gives'] | null>(null)
  const [shown, setShown] = useState<Shown>({ is: 'list' })
  const [gate] = useState(() => createGate(ask as Ask))
  const { run, useReading, isBusy, refusal } = useTask()

  const read = async () => setKnown(await ask('GET /api/devices'))
  useReading(online, read)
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

  const keepApp = () => run(async () => {
    await ask('DELETE /api/handover')
    setShown({ is: 'list' })
    await read()
  })

  const askToSignOut = () => run(async () => setShown({ is: 'signing-out', waiting: await online.countWaiting() }))

  if (shown.is === 'claude') return <Suspense><ClaudeSetup gate={gate} onClose={list} /></Suspense>
  if (shown.is === 'codes') {
    const { after } = shown
    return (
      <NewCodes
        online={online} onNo={list} onClose={list} no={after === null ? 'Annuler' : 'Garder mes codes'}
        title={after === null ? 'Faire de nouveaux codes ?' : 'Faire aussi de nouveaux codes ?'}
        why={after === null ? "Dix nouveaux codes, montrés une seule fois. Préparez de quoi les imprimer ou les enregistrer." : `« ${after} » est retiré. S'il était dans d'autres mains, des codes de secours faits ou lus sur lui ouvriraient encore votre compte.`}
      />
    )
  }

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
          {isHandover && <button type="button" className="button" disabled={isBusy} onClick={() => void keepApp()}>Ne plus transmettre</button>}
          <button type="button" className="button" onClick={list}>Terminé</button>
        </div>
      </Dialog>
    )
  }

  if (shown.is === 'handing-over') {
    return (
      <Dialog title="Transmettre l'app ?" onClose={list}>
        <p>{typeset('Le nouvel architecte aura tous les projets en ligne. Dès que son appareil sera enregistré, les vôtres seront retirés, avec vos codes, vos liens et la connexion à Claude.')}</p>
        <p>Les projets gardés seulement sur vos appareils y restent.</p>
        {refusal}
        <div className="dialog-buttons">
          <button type="button" className="button" onClick={list}>Annuler</button>
          <button type="button" className="button is-main" disabled={isBusy} onClick={() => void invite('handover')}>Continuer</button>
        </div>
      </Dialog>
    )
  }

  if (shown.is === 'signing-out') {
    const { waiting } = shown
    return (
      <Dialog title="Se déconnecter ?" onClose={list}>
        <p>Vos projets en ligne quitteront cet appareil et vous attendront à la prochaine connexion. Ceux de cet appareil y restent.</p>
        {waiting > 0 && <p className="incomplete">{waiting === 1 ? "Un changement n'est pas encore en ligne et sera perdu." : `${waiting} changements ne sont pas encore en ligne et seront perdus.`}</p>}
        {refusal}
        <div className="dialog-buttons">
          <button type="button" className="button" onClick={list}>Annuler</button>
          <button type="button" className="button is-main" disabled={isBusy} onClick={() => void run(online.signOut).then((isDone) => { if (isDone) onClose() })}>Se déconnecter</button>
        </div>
      </Dialog>
    )
  }

  if (shown.is === 'removing') {
    const { what, id, name } = shown
    const remove = () => run(() => gone(what === 'device' ? ask('DELETE /api/devices/:device', { at: { device: id } }) : ask('DELETE /api/sessions/:session', { at: { session: id } })))
    return (
      <Dialog title={typeset(what === 'device' ? `Retirer « ${name} » ?` : `Fermer la connexion de « ${name} » ?`)} onClose={list}>
        <p>{what === 'device'
          ? "Cet appareil n'ouvrira plus vos projets en ligne. Il faudra une invitation pour l'ajouter à nouveau."
          : "Il faudra s'y connecter à nouveau pour ouvrir vos projets en ligne."}</p>
        <p>{typeset("Ses copies de ces projets s'effaceront dès qu'il aura une connexion. Si Claude a été relié depuis là, il ne le sera plus, et les invitations pas encore utilisées ne serviront plus.")}</p>
        {refusal}
        <div className="dialog-buttons">
          <button type="button" className="button" onClick={list}>Garder</button>
          <button type="button" className="button is-main" disabled={isBusy} onClick={() => void remove().then((isDone) => { if (isDone) setShown({ is: 'codes', after: name }) })}>{what === 'device' ? 'Retirer' : 'Fermer'}</button>
        </div>
      </Dialog>
    )
  }

  const codesLeft = me?.isSignedIn ? me.codesLeft : 0
  const nameOf = (id: string | null) => known?.devices.find((device) => device.id === id)?.name ?? 'Code de secours'
  const own = known?.sessions.find(({ isThis }) => isThis)?.device
  return (
    <Dialog title="Votre compte" onClose={onClose}>
      <h3>Appareils</h3>
      <ul className="rows is-plain account-rows">
        {known?.devices.map((device) => (
          <li key={device.id}>
            <span>{device.name}<small>{[...(device.id === own ? ['cet appareil'] : []), device.used === null ? `ajouté ${onDay(device.added)}` : `utilisé ${onDay(device.used)}`].join(', ')}</small></span>
            {/* This one leaves by signing out, which is not for good. */}
            {device.id !== own && known.devices.length > 1 && <button type="button" className="button" aria-label={`Retirer ${device.name}`} disabled={isBusy} onClick={() => setShown({ is: 'removing', what: 'device', id: device.id, name: device.name })}>Retirer</button>}
          </li>
        ))}
      </ul>
      <button type="button" className="link" disabled={isBusy} onClick={() => void invite('invitation')}>Ajouter un appareil</button>

      <h3>Connexions ouvertes</h3>
      <ul className="rows is-plain account-rows">
        {known?.sessions.map(({ id, device, since, seen, isThis }) => (
          <li key={id}>
            <span>{nameOf(device)}<small>{isThis ? `cet appareil, depuis ${onDay(since)}` : `vu ${onDay(seen)}`}</small></span>
            {!isThis && <button type="button" className="button" aria-label={`Fermer la connexion de ${nameOf(device)}`} disabled={isBusy} onClick={() => setShown({ is: 'removing', what: 'session', id, name: nameOf(device) })}>Fermer</button>}
          </li>
        ))}
      </ul>

      <h3>Claude</h3>
      <button type="button" className="link" disabled={isBusy} onClick={() => setShown({ is: 'claude' })}>Votre compte Claude</button>

      <h3>Codes de secours<span className="figure">{codesLeft === 1 ? 'il en reste 1' : `il en reste ${codesLeft}`}</span></h3>
      {codesLeft < FEW && <p className="incomplete">Faites de nouveaux codes : sans eux, perdre vos appareils ferme votre compte.</p>}
      <button type="button" className="link" disabled={isBusy} onClick={() => setShown({ is: 'codes', after: null })}>Faire de nouveaux codes</button>

      <h3>Un autre architecte</h3>
      {typeof known?.handover === 'number' && (
        <>
          <p className="incomplete">L'adresse pour transmettre l'app peut servir {until(known.handover)}.</p>
          <button type="button" className="link" disabled={isBusy} onClick={() => void keepApp()}>Ne plus transmettre</button>
        </>
      )}
      <button type="button" className="link" disabled={isBusy} onClick={() => setShown({ is: 'handing-over' })}>Transmettre l'app</button>
      {refusal}
      <div className="dialog-buttons">
        <button type="button" className="button" disabled={isBusy} onClick={() => void askToSignOut()}>Se déconnecter</button>
        <button type="button" className="button is-main" onClick={onClose}>Fermer</button>
      </div>
    </Dialog>
  )
}
