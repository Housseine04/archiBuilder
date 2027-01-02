import type { Api, Device, Invitation, Me, Registered } from '../../src/online/types'
import { fields, json, name } from '../given'
import { DEVICE_INVITATION, HANDOVER_INVITATION, MINUTE, PROVED, SESSION_IDLE } from '../limits'
import { invalid, missing, Refusal } from '../refusal'
import { base64url, codeOf, newCode, newToken, printOf, randomBytes, sealOf } from '../secrets'
import { createFacts, type Store } from '../store'
import { createAttempts } from './attempts'
import { createChallenges } from './challenges'
import { createLibrary } from './library'
import { createLinks } from './links'
import { challengeIn, madePasskey, registrationOptions, signInOptions, usedPasskey, type Passkey, type Place } from './passkeys'
import { createProjectList } from './project-list'

/** Who asks: the print of the cookie, or null without one, and a word for where the request comes from, which is never written down. */
interface Asker extends Place {
  print: string | null
  from: string
}

interface SessionRow {
  print: string
  id: string
  /** Null after a recovery code. */
  device: string | null
  since: number
  seen: number
  /** When a passkey or a code was last used for it. */
  proved: number
}

type DeviceRow = Passkey & Device

/** Where something was allowed from. It holds until the architect removes that device or that session, or hands the app over. */
export interface Source {
  owner: number
  session: string
  device: string
}

/** What lets a passkey be registered. */
type Grant = 'first' | 'owner' | 'device' | 'session'

const CODES = 10
/** `seen` is written once in this time at most. */
const SEEN_EVERY = 60 * MINUTE

const signedOut = () => new Refusal('signed-out', 'Connectez-vous pour continuer.')
const notProved = () => new Refusal('confirm', "Confirmez que c'est bien vous : connectez-vous à nouveau avec cet appareil.")
const notADevice = () => new Refusal('confirm', "Un code de secours ne suffit pas pour relier Claude. Ajoutez d'abord cet appareil, ou connectez-vous avec un appareil déjà ajouté.")
const unknownDevice = () => new Refusal('refused', "Cet appareil n'a pas été reconnu. Réessayez, ou utilisez un code de secours.")
const wrongCode = () => new Refusal('refused', "Ce code n'est pas bon, ou il a déjà servi.")
const wrongInvitation = () => new Refusal('refused', "Cette invitation n'est pas bonne, ou elle n'est plus valable.")

/** The one account: devices, sessions, recovery codes, list of the projects and links. `firstInvitation` is the print of the secret that opens the first registration. */
export function createAccount({ store, now, firstInvitation, wakeAt }: {
  store: Store
  now: () => number
  firstInvitation: string | undefined
  wakeAt: (time: number) => void
}) {
  store.all('CREATE TABLE IF NOT EXISTS passkeys (id TEXT PRIMARY KEY, credential TEXT UNIQUE, key BLOB, counter INTEGER, ways TEXT, host TEXT, name TEXT, added INTEGER, used INTEGER)')
  store.all('CREATE TABLE IF NOT EXISTS sessions (print TEXT PRIMARY KEY, id TEXT, device TEXT, since INTEGER, seen INTEGER, proved INTEGER) WITHOUT ROWID')
  store.all('CREATE TABLE IF NOT EXISTS codes (print TEXT PRIMARY KEY) WITHOUT ROWID')
  store.all('CREATE TABLE IF NOT EXISTS invitations (grants TEXT PRIMARY KEY, print TEXT, ends INTEGER) WITHOUT ROWID')
  // Devices and sessions that the architect removed, and the prints of their cookies.
  store.all('CREATE TABLE IF NOT EXISTS removed (id TEXT PRIMARY KEY) WITHOUT ROWID')
  const facts = createFacts(store)
  const key = facts.read<string>('key') ?? base64url(randomBytes(32))
  facts.write('key', key)
  const challenges = createChallenges(store, key, now)
  const attempts = createAttempts(now, (minutes) => `Trop d'essais. Réessayez dans ${minutes} min, ou utilisez un autre moyen de vous connecter.`)
  const projects = createProjectList(store, now, wakeAt)
  const links = createLinks(store, now)
  const library = createLibrary(store, now)

  /** Counts the owners, one after the other. 0: nobody is registered yet. */
  const owner = () => facts.read<number>('owner') ?? 0

  const sessionOf = (print: string | null): SessionRow | undefined => {
    const row = print === null ? undefined : store.all<SessionRow>('SELECT * FROM sessions WHERE print = ?', print)[0]
    return row && now() - row.seen < SESSION_IDLE ? row : undefined
  }
  const deviceOf = (id: string | null) => (id === null ? undefined : store.all<DeviceRow>('SELECT * FROM passkeys WHERE id = ?', id)[0])
  const nameOf = ({ device }: SessionRow) => deviceOf(device)?.name ?? 'Code de secours'
  const isRemoved = (...ids: string[]) => ids.some((id) => store.all('SELECT 1 FROM removed WHERE id = ?', id).length > 0)
  const meOf = (session: SessionRow | undefined, print: string | null = null): Me => (session
    ? { isSignedIn: true, device: nameOf(session), codesLeft: store.all('SELECT print FROM codes').length }
    : { isSignedIn: false, isNew: owner() === 0, ...(print !== null && isRemoved(print) && { isRemoved: true }) })

  /** A new cookie at each sign-in. The session of the browser goes on, and so do the screens that it has open. */
  function start(print: string, device: string | null, before: string | null) {
    const old = sessionOf(before)
    store.all('DELETE FROM sessions WHERE print = ? OR seen < ?', before ?? '', now() - SESSION_IDLE)
    store.all('INSERT INTO sessions VALUES (?, ?, ?, ?, ?, ?)', print, old?.id ?? crypto.randomUUID(), device, old?.since ?? now(), now(), now())
  }

  const proved = (print: string | null): SessionRow => {
    const session = sessionOf(print)
    if (!session) throw signedOut()
    if (now() - session.proved >= PROVED) throw notProved()
    return session
  }

  const note = (ids: readonly string[]) => { for (const id of ids) store.all('INSERT OR IGNORE INTO removed VALUES (?)', id) }

  /** They may have been in other hands: what they allowed ends too. Nobody can tell which one made an invitation, so that all of them end. */
  function remove(ids: readonly string[]) {
    store.all('DELETE FROM invitations')
    note(ids)
  }

  /** What was typed can be the first invitation, exactly as its author wrote it, or a code made here. */
  async function printsOf(invitation: string | null) {
    return invitation === null ? null : { text: await printOf(invitation.trim()), code: await printOf(codeOf(invitation)) }
  }

  function grantOf(invitation: { text: string; code: string } | null, print: string | null): Grant {
    if (!invitation) {
      proved(print)
      return 'session'
    }
    if (owner() === 0) {
      if (firstInvitation === undefined || invitation.text !== firstInvitation.trim().toLowerCase()) throw wrongInvitation()
      return 'first'
    }
    const [found] = store.all<{ grants: 'owner' | 'device' }>('SELECT grants FROM invitations WHERE print = ? AND ends > ?', invitation.code, now())
    if (!found) throw wrongInvitation()
    return found.grants
  }

  const isNewOwner = (grant: Grant) => grant === 'first' || grant === 'owner'
  /** Until when an invitation that was not used yet can be, or null without one. */
  const endOf = (grants: 'owner' | 'device') => store.all<{ ends: number }>('SELECT ends FROM invitations WHERE grants = ? AND ends > ?', grants, now())[0]?.ends ?? null
  /** The links that open now, by project. Those of a deleted project open nothing. */
  function openLinks() {
    const counts = links.counts()
    return projects.all().projects.flatMap(({ id, name, removed }) => (removed === null && counts.has(id) ? [{ project: id, name, count: counts.get(id)! }] : []))
  }
  const limited = <T>(invitation: string | null, { from }: Asker, work: () => Promise<T>) => (invitation === null ? work() : attempts.count(`invitation ${from}`, work))

  async function invite(grants: 'owner' | 'device', print: string | null, lasts: number): Promise<Invitation> {
    const code = newCode()
    const printed = await printOf(codeOf(code))
    proved(print)
    const ends = now() + lasts
    store.all('INSERT OR REPLACE INTO invitations VALUES (?, ?, ?)', grants, printed, ends)
    return { code, ends }
  }

  async function makeCodes() {
    const codes = Array.from({ length: CODES }, newCode)
    const prints = await Promise.all(codes.map((code) => printOf(codeOf(code))))
    return {
      codes,
      keep() {
        store.all('DELETE FROM codes')
        for (const print of prints) store.all('INSERT INTO codes VALUES (?)', print)
      },
    }
  }

  return {
    projects,
    links,
    library,

    me: ({ print }: Asker): Me => meOf(sessionOf(print), print),

    /** Who is signed in. Refused without a session, and when the project cannot be opened. */
    enter(print: string | null, project: string | null): { session: string } {
      const session = sessionOf(print)
      if (!session) throw signedOut()
      if (project !== null && !projects.isThere(project)) throw missing()
      if (now() - session.seen > SEEN_EVERY) store.all('UPDATE sessions SET seen = ? WHERE print = ?', now(), session.print)
      return { session: session.id }
    },

    /**
     * From where someone else is let in, which asks for a recent passkey. `name` is the one of the device.
     * A recovery code is not enough: whoever found it would leave somebody here whom the list of the devices does not show.
     */
    source(print: string): Source & { name: string } {
      const session = proved(print)
      if (session.device === null) throw notADevice()
      return { owner: owner(), session: session.id, device: session.device, name: nameOf(session) }
    },
    isTrusted: ({ owner: by, session, device }: Source): boolean => by === owner() && !isRemoved(session, device),

    hasSession: (id: string) => store.all('SELECT 1 FROM sessions WHERE id = ?', id).length > 0,

    openLink: (token: string) => links.open(token, projects.isThere),

    /** The project is gone for good. */
    forget(project: string) {
      projects.forget(project)
      links.forget(project)
    },

    signInOptions: async ({ host }: Place) => signInOptions(host, await challenges.give('sign-in', host)),

    signIn: (asker: Asker, text: string): Promise<{ token: string; me: Me }> => attempts.count(`passkey ${asker.from}`, async () => {
      const { response } = fields(json(text), 'response')
      const credential = (response as { id?: unknown } | null)?.id
      const [passkey] = typeof credential === 'string' ? store.all<DeviceRow>('SELECT * FROM passkeys WHERE credential = ? AND host = ?', credential, asker.host) : []
      const counter = passkey && await usedPasskey(response, asker, passkey, (challenge) => challenges.isOurs(challenge, 'sign-in', asker.host))
      if (!passkey || counter === undefined || counter === null) throw unknownDevice()
      const token = newToken()
      const print = await printOf(token)
      store.together(() => {
        if (!challenges.spend(challengeIn(response))) throw unknownDevice()
        // It may have been removed while it was checked.
        if (store.all('UPDATE passkeys SET counter = ?, used = ? WHERE id = ? RETURNING id', counter, now(), passkey.id).length === 0) throw unknownDevice()
        start(print, passkey.id, asker.print)
      })
      return { token, me: meOf(sessionOf(print)) }
    }),

    signInWithCode: (asker: Asker, text: string): Promise<{ token: string; me: Me }> => attempts.count(`code ${asker.from}`, async () => {
      const { code } = fields(json(text), 'code')
      if (typeof code !== 'string') throw invalid()
      const [given, token] = [await printOf(codeOf(code)), newToken()]
      const print = await printOf(token)
      store.together(() => {
        if (store.all('DELETE FROM codes WHERE print = ? RETURNING print', given).length === 0) throw wrongCode()
        facts.write('codeUsed', now())
        start(print, null, asker.print)
      })
      return { token, me: meOf(sessionOf(print)) }
    }),

    registrationOptions(asker: Asker, text: string) {
      const invitation = invitationIn(fields(json(text), 'invitation'))
      return limited(invitation, asker, async () => {
        const isNew = isNewOwner(grantOf(await printsOf(invitation), asker.print))
        const user = await sealOf(key, `owner ${owner() + (isNew ? 1 : 0)}`)
        const known = isNew ? [] : store.all<Passkey>('SELECT * FROM passkeys WHERE host = ?', asker.host)
        return registrationOptions(asker.host, user.slice(), await challenges.give('register', asker.host), known)
      })
    },

    /** `isNewOwner`: every screen that was open must be closed. */
    register(asker: Asker, text: string): Promise<{ token: string; registered: Registered; isNewOwner: boolean }> {
      const { name: named, response, ...ticket } = fields(json(text), 'invitation', 'name', 'response')
      const device = name(named, 60)
      const invitation = invitationIn(ticket)
      return limited(invitation, asker, async () => {
        const prints = await printsOf(invitation)
        grantOf(prints, asker.print)
        const passkey = await madePasskey(response, asker, (challenge) => challenges.isOurs(challenge, 'register', asker.host))
        if (!passkey) throw new Refusal('refused', "Cet appareil n'a pas pu être ajouté. Réessayez.")
        const [token, codes] = [newToken(), await makeCodes()]
        const print = await printOf(token)
        const isNew = store.together(() => {
          const grant = grantOf(prints, asker.print)
          if (!challenges.spend(challengeIn(response))) throw new Refusal('refused', "Cet appareil n'a pas pu être ajouté. Réessayez.")
          if (isNewOwner(grant)) {
            const prints = store.all<{ print: string }>('SELECT print FROM sessions').map(({ print }) => print)
            for (const table of ['passkeys', 'sessions', 'codes', 'invitations', 'removed']) store.all(`DELETE FROM ${table}`)
            note(prints)
            links.forgetAll()
            facts.remove('codeUsed')
            facts.write('owner', owner() + 1)
            codes.keep()
          } else {
            store.all('DELETE FROM invitations WHERE grants = ?', grant)
          }
          const id = crypto.randomUUID()
          const { credential, key, counter, ways } = passkey
          if (store.all('SELECT id FROM passkeys WHERE credential = ?', credential).length > 0) throw new Refusal('refused', 'Cet appareil est déjà ajouté.')
          store.all('INSERT INTO passkeys VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)', id, credential, key, counter, ways, asker.host, device, now())
          start(print, id, asker.print)
          return isNewOwner(grant)
        })
        return { token, registered: { codes: isNew ? codes.codes : null }, isNewOwner: isNew }
      })
    },

    /** The session that ended, if there was one. */
    signOut: (print: string): string | null =>
      store.all<{ id: string }>('DELETE FROM sessions WHERE print = ? RETURNING id', print)[0]?.id ?? null,

    devices: (print: string): Api['GET /api/devices']['gives'] => ({
      devices: store.all<DeviceRow>('SELECT * FROM passkeys ORDER BY added').map(({ id, name, host, added, used }) => ({ id, name, host, added, used })),
      sessions: store.all<SessionRow>('SELECT * FROM sessions WHERE seen > ? ORDER BY seen DESC', now() - SESSION_IDLE)
        .map(({ id, device, since, seen, print: own }) => ({ id, device, since, seen, isThis: own === print })),
      handover: endOf('owner'),
      invitation: endOf('device'),
      codeUsed: facts.read<number>('codeUsed'),
      links: openLinks(),
    }),

    /** Gives the sessions that ended with it. */
    removeDevice: (id: string): string[] => store.together(() => {
      if (!deviceOf(id)) throw missing()
      if (store.all('SELECT id FROM passkeys').length === 1) throw new Refusal('refused', "C'est le dernier appareil. Ajoutez-en un autre avant de le retirer.")
      store.all('DELETE FROM passkeys WHERE id = ?', id)
      const ended = store.all<{ id: string; print: string }>('DELETE FROM sessions WHERE device = ? RETURNING id, print', id)
      remove([id, ...ended.flatMap((one) => [one.id, one.print])])
      return ended.map((one) => one.id)
    }),

    /** Ended from another device. Signing out is for one screen only, and ends nothing else. */
    endSession: (id: string) => store.together(() => {
      const [ended] = store.all<{ print: string }>('DELETE FROM sessions WHERE id = ? RETURNING print', id)
      if (!ended) throw missing()
      remove([id, ended.print])
    }),

    inviteDevice: (print: string) => invite('device', print, DEVICE_INVITATION),
    inviteOwner: (print: string) => invite('owner', print, HANDOVER_INVITATION),
    keepOwner() { store.all("DELETE FROM invitations WHERE grants = 'owner'") },
    endInvitation() { store.all("DELETE FROM invitations WHERE grants = 'device'") },

    async renewCodes(print: string): Promise<{ codes: string[] }> {
      const { codes, keep } = await makeCodes()
      proved(print)
      store.together(keep)
      return { codes }
    },
  }
}

export type Account = ReturnType<typeof createAccount>

function invitationIn({ invitation }: Record<string, unknown>): string | null {
  if (invitation === undefined) return null
  if (typeof invitation !== 'string') throw invalid()
  return invitation
}
