import { useState } from 'react'
import type { Online } from '../../online/online'
import { Icon } from '../parts/icons'
import { recall, remember } from '../remembered'
import { useStore } from '../store'
import { RecoveryCodes } from './codes'
import { deviceName } from './device'
import { useTask } from './use-task'

interface SignInProps {
  online: Online
  /** The code of the address, when the app was opened from an invitation. */
  invitation: string | null
  /** The number of projects of this device, where signing in is the first page. Null when it was asked for from the app. */
  here: number | null
  /** `isFirst` when this device was just registered: it is then time to ask which projects go online. */
  onDone(isFirst: boolean): void
  /** Goes on without an account. */
  onClose(): void
}

/** `device`: signed in with a recovery code, one only has to register this device to have Face ID again. */
type Way = 'passkey' | 'code' | 'invitation' | 'device'

/** The way in: the passkey first, and the others for the day when it is not there. */
export function SignIn({ online: { account }, invitation, here, onDone, onClose }: SignInProps) {
  const me = useStore(account.state, (state) => state.me)
  const isNew = me?.isSignedIn === false && me.isNew
  const [way, setWay] = useState<Way>(invitation ? 'invitation' : 'passkey')
  const [codes, setCodes] = useState<string[] | null>(null)
  const { run, isBusy, tell, refusal } = useTask()

  function go(next: Way) {
    tell(null)
    setWay(next)
  }

  const signIn = (job: () => Promise<string | null>, then: () => void) => run(async () => {
    const reason = await job()
    if (reason) tell(reason)
    else then()
  })

  const register = (name: string, code: string | undefined) => run(async () => {
    // Written before they come: from then on, losing the page or the connection would lose them without a word.
    const before = recall('codes')
    if (code) remember('codes', 'unseen')
    const result = await account.register(name, code)
    if ('codes' in result ? !result.codes : !result.isPerhapsDone) remember('codes', before)
    if ('reason' in result) tell(result.reason)
    else if (result.codes) setCodes(result.codes)
    else onDone(true)
  })

  const title = isNew && way === 'invitation' ? 'Créer votre compte' : way === 'invitation' || way === 'device' ? 'Ajouter cet appareil' : 'Vos projets en ligne'

  return (
    <div className="sign-in">
      <div className="sign-in-page">
        {codes
          ? <><h1>Vos codes de secours</h1><RecoveryCodes codes={codes} onDone={() => onDone(true)} /></>
          : (
            <>
              <img src="icon.svg" alt="" width="72" height="72" />
              <h1>{title}</h1>
              {way === 'passkey' && !isNew && (
                <>
                  <p>Avec Face ID, votre empreinte ou le code de l'appareil.</p>
                  <button type="button" className="button is-main" disabled={isBusy} onClick={() => void signIn(account.signIn, () => onDone(false))}>Se connecter</button>
                </>
              )}
              {way === 'passkey' && isNew && <p>Personne n'a encore de compte ici. Il se crée avec le code d'invitation que vous avez reçu.</p>}
              {way === 'code' && (
                <form className="stack" autoComplete="off" onSubmit={(event) => {
                  event.preventDefault()
                  const code = textOf(event.currentTarget, 'code')
                  void signIn(() => account.signInWithCode(code), () => go('device'))
                }}>
                  <p>Chaque code de secours ne sert qu'une fois.</p>
                  <label className="tall-field"><span>Code de secours</span><input className="wide-input" name="code" type="text" required autoFocus autoCapitalize="none" autoCorrect="off" spellCheck={false} /></label>
                  <button type="submit" className="button is-main" disabled={isBusy}>Se connecter</button>
                </form>
              )}
              {(way === 'invitation' || way === 'device') && (
                <form
                  className="stack" autoComplete="off" onSubmit={(event) => {
                    event.preventDefault()
                    void register(textOf(event.currentTarget, 'name'), way === 'device' ? undefined : invitation ?? textOf(event.currentTarget, 'code'))
                  }}
                >
                  <p>Cet appareil ouvrira vos projets avec Face ID, votre empreinte ou son code.</p>
                  {way === 'invitation' && !invitation && <label className="tall-field"><span>Code d'invitation</span><input className="wide-input" name="code" type="text" required autoFocus autoCapitalize="none" autoCorrect="off" spellCheck={false} /></label>}
                  <label className="tall-field"><span>Nom de cet appareil</span><input className="wide-input" name="name" type="text" required maxLength={60} defaultValue={deviceName()} /></label>
                  <button type="submit" className="button is-main" disabled={isBusy}>Continuer</button>
                </form>
              )}
              {refusal}
              <div className="sign-in-ways">
                {way === 'device' && <button type="button" className="link" onClick={() => onDone(false)}>Plus tard</button>}
                {way !== 'passkey' && way !== 'device' && !isNew && <button type="button" className="link" onClick={() => go('passkey')}>Se connecter avec cet appareil</button>}
                {way !== 'code' && way !== 'device' && !isNew && <button type="button" className="link" onClick={() => go('code')}>Utiliser un code de secours</button>}
                {way !== 'invitation' && way !== 'device' && <button type="button" className="link" onClick={() => go('invitation')}>J'ai un code d'invitation</button>}
                {here === 0 && way !== 'device' && <button type="button" className="link" onClick={onClose}>Continuer sans compte</button>}
              </div>
              {here !== null && here > 0 && way !== 'device' && (
                <div className="sign-in-here">
                  <p>{here === 1 ? 'Un projet est gardé sur cet appareil seulement.' : `${here} projets sont gardés sur cet appareil seulement.`}</p>
                  <button type="button" className="button" onClick={onClose}>{here === 1 ? "L'ouvrir sans se connecter" : 'Les ouvrir sans se connecter'}</button>
                </div>
              )}
            </>
          )}
      </div>
      {!codes && here === null && <button type="button" className="icon-button sign-in-close" aria-label="Continuer sans compte" onClick={onClose}><Icon name="close" /></button>}
    </div>
  )
}

const textOf = (form: HTMLFormElement, name: string) => String(new FormData(form).get(name) ?? '').trim()
