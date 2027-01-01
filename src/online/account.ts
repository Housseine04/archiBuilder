import { startAuthentication, startRegistration, WebAuthnError } from '@simplewebauthn/browser'
import { createStore, type Store } from '../app/store'
import { isRefused, Lost, reasonOf, Refused, type Client } from './api'
import type { Copies } from './copies'
import type { Me } from './types'

/** The ceremonies of the browser: Face ID, a fingerprint or the code of the device. */
export interface Passkeys {
  create: typeof startRegistration
  get: typeof startAuthentication
}

export interface Account {
  /** Who is signed in, as far as this device knows. Null until it does. */
  state: Store<{ me: Me | null }>
  /** Asks the server. Without an answer, what this device knew stays. */
  refresh(): Promise<void>
  /** These give the reason in French when it does not work, or null. */
  signIn(): Promise<string | null>
  signInWithCode(code: string): Promise<string | null>
  /** Gives the recovery codes the first time, and null for one more device. `isPerhapsDone` when nobody knows whether it was done. */
  register(name: string, invitation?: string): Promise<{ codes: string[] | null } | { reason: string; isPerhapsDone: boolean }>
  /** For what asks for a recent passkey: signs in again when the server wants it, then does the same thing. */
  confirmed<T>(job: () => Promise<T>): Promise<T>
  /** The server no longer knows this session. */
  expired(): void
}

/** What went wrong with the passkey. The browser does not say more: the architect gave up, waited too long, or has no passkey here. */
const WORDS: Partial<Record<string, string>> = {
  NotAllowedError: "L'identification n'a pas abouti. Réessayez.",
  AbortError: "L'identification n'a pas abouti. Réessayez.",
  InvalidStateError: 'Cet appareil est déjà enregistré. Connectez-vous.',
}
/** The server may have taken it before the connection was lost. The code of the invitation is then of no more use. */
const PERHAPS = 'Pas de connexion. Quand elle sera revenue, essayez de vous connecter avec cet appareil : il est peut-être déjà ajouté. Sinon, recommencez.'
const TRY = 'Cet appareil est peut-être déjà ajouté : essayez de vous connecter avec lui.'
const IMPOSSIBLE = "Ce navigateur ne permet pas de se connecter avec Face ID, une empreinte ou le code de l'appareil."

const reasonFor = (error: unknown): string =>
  (error instanceof WebAuthnError || error instanceof DOMException ? WORDS[error.name] ?? IMPOSSIBLE : reasonOf(error))

export function createAccount({ ask }: Client, passkeys: Passkeys, copies: Pick<Copies, 'me' | 'keepMe'>): Account {
  const state = createStore<{ me: Me | null }>({ me: null })
  /** This device was sent once without a clear answer: it may be in the account. */
  let isInDoubt = false

  function know(me: Me) {
    state.set({ me })
    void copies.keepMe(me).catch(() => undefined)
  }

  async function prove(): Promise<void> {
    const optionsJSON = await ask('POST /api/sign-in/options')
    know(await ask('POST /api/sign-in', { body: { response: await passkeys.get({ optionsJSON }) } }))
  }

  const told = (job: Promise<unknown>) => job.then(() => null, reasonFor)

  return {
    state,
    async refresh() {
      const before = state.get().me ?? await copies.me().catch(() => null)
      if (before && !state.get().me) state.set({ me: before })
      know(await ask('GET /api/me'))
    },
    signIn: () => told(prove()),
    signInWithCode: (code) => told(ask('POST /api/sign-in/code', { body: { code } }).then(know)),
    async register(name, invitation) {
      const ticket = invitation === undefined ? {} : { invitation }
      let isSent = false
      try {
        const optionsJSON = await ask('POST /api/register/options', { body: ticket })
        const response = await passkeys.create({ optionsJSON })
        isSent = true
        const { codes } = await ask('POST /api/register', { body: { ...ticket, name, response } })
        // The codes are shown once: nothing that fails from here on may hide them.
        await ask('GET /api/me').then(know, () => undefined)
        return { codes }
      } catch (error) {
        isInDoubt ||= isSent && (error instanceof Lost || isRefused(error, 'refused'))
        if (error instanceof Lost) return { reason: isSent ? PERHAPS : reasonFor(error), isPerhapsDone: isSent }
        // Somebody may have an account since: the page then shows the other ways in.
        await ask('GET /api/me').then(know, () => undefined)
        // The invitation was good a moment ago: the browser sends again by itself what had no answer, and it serves once.
        const isPerhapsDone = isInDoubt && isRefused(error, 'refused')
        return { reason: isPerhapsDone ? `${reasonFor(error)} ${TRY}` : reasonFor(error), isPerhapsDone }
      }
    },
    async confirmed(job) {
      try {
        return await job()
      } catch (error) {
        if (!isRefused(error, 'confirm')) throw error
        await prove().catch((failed: unknown) => { throw new Refused({ code: 'confirm', text: reasonFor(failed) }) })
        return job()
      }
    },
    expired() {
      const { me } = state.get()
      if (me?.isSignedIn !== false) know({ isSignedIn: false, isNew: false })
    },
  }
}
