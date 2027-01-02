import type {
  AuthenticationResponseJSON, PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON, RegistrationResponseJSON,
} from '@simplewebauthn/browser'
import type { Mine } from '../app/mine'
import type { HistoryEntry, Version } from '../core/session'
import type { Collection, Command, Id, Project } from '../core/types'
import type { ReadingApi } from '../reading/exchange'

/**
 * What the app and the server say to each other. Everything is JSON, except the bytes of the files and the copy of a project.
 * Times are in milliseconds since 1970, sizes in bytes. Identifiers given by the app come from crypto.randomUUID().
 * The cookie of the session is set and read by the server alone. Every refusal is a `Problem`, whatever the address.
 */

/**
 * How a page says which format of the project it knows, the VERSION of src/app/version.ts: in this header of everything it asks,
 * and under this name in the address of its live line, which has no headers. A page of before says nothing.
 */
export const FORMAT = { header: 'Archibuilder-Format', query: 'format' } as const

/**
 * What a page of before is told, whatever it asks of a project online: it shows these words, and nothing else can reach it. They name the only way
 * to the newer version: loaded again by the browser, such a page comes back as it is, and the line at its foot alone takes the newer one.
 * A change that it kept as refused carries these very words, by which the newer page knows it: they stay as they are while such a page may be on a device.
 */
export const OUTDATED = "Les projets en ligne demandent la nouvelle version d'archiBuilder. Au bas de l'écran, touchez « Recharger » sur la ligne « Nouvelle version prête ». Si cette ligne n'y est pas, rechargez la page, ou fermez archiBuilder puis rouvrez-le : elle apparaît après quelques secondes. Rien n'est perdu : un changement refusé pour cela sera envoyé par la nouvelle version."

// ---------------------------------------------------------------- refusals

export interface Problem {
  /**
   * `signed-out` 401: show the sign-in screen. `confirm` 403: sign in again with the passkey, then send the same thing again.
   * `missing` 404. `behind` 409: take the `news` in, then send the change again. `refused` 422: the reason of the core, or a rule of the account.
   * `invalid` 400. `too-large` 413. `too-many` 429: wait `wait` seconds. `full` 507: no room left. `failed` 500: nothing was changed.
   * `outdated` 422: the page knows an older format than the projects online have, and for a project `text` is `OUTDATED`. Nothing works until the newer version is loaded.
   */
  code: 'signed-out' | 'confirm' | 'missing' | 'behind' | 'refused' | 'outdated' | 'invalid' | 'too-large' | 'too-many' | 'full' | 'failed'
  /** In French, ready to display. */
  text: string
  news?: News
  wait?: number
  /** Refused by the core: which command of the group. */
  index?: number
  /** A step cannot be cancelled: the later steps that depend on it. */
  steps?: Id[]
}

// ---------------------------------------------------------------- the account

export type Me =
  /** `isNew`: nobody is registered yet, the first invitation is awaited. `isRemoved`: the architect took this device out, and nothing of the account may stay on it. */
  | { isSignedIn: false; isNew: boolean; isRemoved?: true }
  | { isSignedIn: true; device: string; codesLeft: number }

/** What lets a passkey be registered. Without it, the present session does, when its passkey was used in the last minutes. */
export interface Ticket {
  /** The first invitation or the one of a handover, or the code that a signed-in device shows to add another one. */
  invitation?: string
}

export interface Registered {
  /** Ten recovery codes, shown once. Null when a device was added: the codes stay the same. */
  codes: string[] | null
}

export interface Device {
  id: Id
  name: string
  /** A passkey works at one address only. */
  host: string
  added: number
  /** Last sign-in, null when there was none since the device was added. */
  used: number | null
}

export interface SignedIn {
  id: Id
  /** Null for a sign-in with a recovery code. */
  device: Id | null
  since: number
  seen: number
  isThis: boolean
}

/** Shown once. The address to open on the other device is `/#invitation=<code>`: what follows # is never sent to a server. */
export interface Invitation {
  code: string
  ends: number
}

// ---------------------------------------------------------------- projects

export interface ProjectCard {
  id: Id
  name: string
  created: number
  changed: number
  isArchived: boolean
  /** Time of its deletion. It can be taken back until `ends`, then it is gone with its files. */
  removed: { at: number; ends: number } | null
  /** Room taken by its files. */
  used: number
}

export interface Storage {
  used: number
  limit: number
}

/** The views saved by the architect. The server keeps them as they are. */
export type Views = readonly unknown[]

export type Operation =
  | { do: 'run'; label: string; commands: Command[] }
  /** Takes back the last step that still stands, or does again the last one taken back. */
  | { do: 'undo' }
  | { do: 'redo' }
  /** Takes back one step of the history, with everything of the same request of Claude. */
  | { do: 'cancel'; step: Id }
  /** Keeps the present state under a name. The version has the identifier of the change. */
  | { do: 'save'; name: string }
  /** Brings a version back as a new step. */
  | { do: 'restore'; version: Id }
  | { do: 'views'; views: Views }

export interface Change {
  /** Given by the app and kept when the same change is sent again: it is then done once only. A new step has this identifier. */
  id: Id
  /** The number of the state that the app had before this change. */
  base: number
  operation: Operation
}

/** Steps with the same `request` come from one request of Claude. They are taken back together. */
export type Step = HistoryEntry & { request?: Id }

/** One place of the project: an entry of a collection, one setting, one settled question, what Claude replaced, or the name (`id` is then empty). */
export interface Placed {
  in: Collection | 'settings' | 'settled' | 'replaced' | 'name'
  id: Id
  /** What is there now. Absent when it was removed. */
  to?: unknown
}

/** What changed after a state of the project. Taking it in gives the state `version`. */
export interface News {
  version: number
  /** The change that led to it, when there is only one. */
  by?: Id
  changes: Placed[]
  /** The whole project, instead of `changes`, when the state was too old. */
  project?: Project
  /** Present when they changed. */
  views?: Views
  versions?: Version[]
  /** New steps, and older ones that were taken back or done again. */
  steps: Step[]
  canUndo: boolean
  canRedo: boolean
}

export interface Opened {
  version: number
  project: Project
  views: Views
  versions: Version[]
  /** The last ones, oldest first. */
  steps: Step[]
  canUndo: boolean
  canRedo: boolean
}

/**
 * GET /api/projects/:id/live?since=<version> as a WebSocket. Each message of the server is a `News`; the first one comes at once when something is newer.
 * Changes are not sent here but with POST, and come back here to every screen, the one that made them included (see `by`).
 * The app may send the text "ping": the answer is "pong". Codes of closing: 4401 signed out, 4404 the project is gone. Otherwise open it again.
 */
export const LIVE = { ping: 'ping', pong: 'pong', signedOut: 4401, gone: 4404 } as const

// ---------------------------------------------------------------- files of a project

/** What the content is, whatever the name of the file says. */
export type FileType = 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp' | 'image/heic'
  /** What the maps gave of the surroundings: see src/around/file.ts. */
  | 'application/vnd.archibuilder.surroundings'

export interface StoredFile {
  id: Id
  name: string
  size: number
  /** Null until its first piece came. */
  type: FileType | null
  at: number
  isComplete: boolean
}

/** Piece n holds the bytes from n × pieceSize. Every piece is full, except the last one. */
export interface Upload {
  file: StoredFile
  pieceSize: number
  /** Numbers of the pieces still to send, in any order. Empty: the file is complete. */
  missing: number[]
}

// ---------------------------------------------------------------- links for clients

/** What a visitor receives. Whatever is not chosen is absent from what is sent, and so are always the sheets, questions, origins, notes, history, address and client. */
export interface Shows {
  /** Null: all of them. */
  storeys: Id[] | null
  furniture: boolean
  people: boolean
  /** With their names. Without them, the building is in one neutral tone. */
  finishes: boolean
  /** The real neighbourhood, which tells where the building is. */
  surroundings: boolean
  /** Names of the rooms. */
  rooms: boolean
  sections: boolean
  elevations: boolean
  views: boolean
}

export interface Link {
  id: Id
  /** Seen by the visitor instead of the name of the project. */
  title: string
  shows: Shows
  created: number
  ends: number | null
}

/** The links of one project that a client can open now: neither ended, nor of a deleted project. */
export interface OpenLinks {
  project: Id
  name: string
  count: number
}

/** The address to send is `/#lien=<token>`. The app reads the token there and sends it in the header `Authorization: Bearer <token>`. */
export interface NewLink {
  link: Link
  /** Shown once. */
  token: string
}

export interface Shared {
  title: string
  /** Complete enough to be displayed like any project. Known values have a neutral origin. */
  project: Project
  views: Views
}

// ---------------------------------------------------------------- the library of the architect

/** What one device did to « Ma bibliothèque » since the server last answered it. A device never says what it has: what another one added stays. */
export interface LibraryChange {
  /** What it held before the account ever answered it. Each is added, unless the account has or had one under that identifier. */
  had: Mine[]
  /** Kept or changed here. */
  put: Mine[]
  removed: Id[]
}

// ---------------------------------------------------------------- addresses

/** `takes` is the body, `gives` the answer. Everything needs a session, except what is marked. */
export interface Api extends ReadingApi {
  /** Open to all, as are the five that follow. `hasExamples`: this is the test address, see src/online/site.ts. */
  'GET /api/me': { takes: null; gives: Me & { hasExamples?: true } }
  'POST /api/sign-in/options': { takes: null; gives: PublicKeyCredentialRequestOptionsJSON }
  'POST /api/sign-in': { takes: { response: AuthenticationResponseJSON }; gives: Me }
  'POST /api/sign-in/code': { takes: { code: string }; gives: Me }
  /** With an invitation, or from a signed-in device. */
  'POST /api/register/options': { takes: Ticket; gives: PublicKeyCredentialCreationOptionsJSON }
  'POST /api/register': { takes: Ticket & { name: string; response: RegistrationResponseJSON }; gives: Registered }
  /** Open to whoever has the token. A wrong, ended or revoked link gives the same `missing`. */
  'GET /api/shared': { takes: null; gives: Shared }
  /** The file of the surroundings, when the link shows them, without what the architect hid. */
  'GET /api/shared/surroundings': { takes: null; gives: Blob }

  'POST /api/sign-out': { takes: null; gives: null }
  /**
   * Everything that opens the account or shows a project, beside the connections of Claude. `handover`, `invitation`: until when the invitation of a new owner,
   * and the one of another device, can be used, or null without one. `codeUsed`: when a recovery code last opened a session. `links`: see `OpenLinks`.
   */
  'GET /api/devices': { takes: null; gives: { devices: Device[]; sessions: SignedIn[]; handover: number | null; invitation: number | null; codeUsed: number | null; links: OpenLinks[] } }
  /** Also ends its sessions. Both end the connections of Claude that were let in from there, and every invitation that was not used yet. Signing out does not. */
  'DELETE /api/devices/:device': { takes: null; gives: null }
  'DELETE /api/sessions/:session': { takes: null; gives: null }
  /** These three ask for a recent passkey: see `confirm`. */
  'POST /api/devices/invitation': { takes: null; gives: Invitation }
  'POST /api/codes': { takes: null; gives: { codes: string[] } }
  /** For a new owner. When it is used, every device, session, code, link and connection of the present one is gone. The projects stay. */
  'POST /api/handover': { takes: null; gives: Invitation }
  /** Taking an invitation back asks for no passkey, like everything that takes access away. */
  'DELETE /api/handover': { takes: null; gives: null }
  'DELETE /api/devices/invitation': { takes: null; gives: null }

  /** Gives everything that the account keeps for every project, after what this device did. Sent again, it changes nothing. */
  'POST /api/library': { takes: LibraryChange; gives: { library: Mine[] } }

  'GET /api/projects': { takes: null; gives: { projects: ProjectCard[]; storage: Storage } }
  'GET /api/projects/:id': { takes: null; gives: Opened }
  /** Makes a project. project.id is the one of the address. Sent again, it changes nothing. */
  'PUT /api/projects/:id': { takes: { project: Project; views: Views }; gives: ProjectCard }
  'PATCH /api/projects/:id': { takes: { name?: string; isArchived?: boolean }; gives: ProjectCard }
  /** Its drawings and pictures too, without its history, its versions and its links. */
  'POST /api/projects/:id/duplicate': { takes: { id: Id; name: string }; gives: ProjectCard }
  'DELETE /api/projects/:id': { takes: null; gives: ProjectCard }
  'POST /api/projects/:id/back': { takes: null; gives: ProjectCard }
  'POST /api/projects/:id/changes': { takes: Change; gives: News }
  /** The steps before the one given in `?before=`, oldest first. */
  'GET /api/projects/:id/steps': { takes: null; gives: { steps: Step[]; hasOlder: boolean } }
  'GET /api/projects/:id/versions/:version': { takes: null; gives: { project: Project } }
  /** A ZIP with the project, its versions, its history and its files. To be opened as a link with `download`. */
  'GET /api/projects/:id/copy': { takes: null; gives: Blob }

  'GET /api/projects/:id/files': { takes: null; gives: { files: StoredFile[]; storage: Storage } }
  /** Starts an upload, or goes on with it when the same id is sent again. */
  'POST /api/projects/:id/files': { takes: { id: Id; name: string; size: number }; gives: Upload }
  'PUT /api/projects/:id/files/:file/pieces/:number': { takes: Blob; gives: Upload }
  'GET /api/projects/:id/files/:file': { takes: null; gives: Blob }
  'DELETE /api/projects/:id/files/:file': { takes: null; gives: null }

  'GET /api/projects/:id/links': { takes: null; gives: { links: Link[] } }
  /** Sent again with the same id, it gives the link another address: nobody has seen the first one. */
  'POST /api/projects/:id/links': { takes: { id: Id; title: string; shows: Shows; ends: number | null }; gives: NewLink }
  'DELETE /api/projects/:id/links/:link': { takes: null; gives: null }
}
