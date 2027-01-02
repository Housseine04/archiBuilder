import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { createAccount } from '../server/account/account'
import { createAccess, type AccessEnv } from '../server/connector/access'
import { createConnector, type Connector } from '../server/connector/connector'
import { createFiles } from '../server/files/files'
import { createPieces } from '../server/files/pieces'
import type { Far, Online } from '../server/online'
import { createRoom } from '../server/project/room'
import { routeTo } from '../server/route'
import type { Store } from '../server/store'
import { VERSION } from '../src/app/version'
import { FORMAT, type News, type Problem, type Views } from '../src/online/types'
import type { Project } from '../src/project'
import { createPasskey, type Options, type Passkey } from './server-passkey'

/** The server as it runs on Cloudflare, with a database of Node instead of theirs, and a clock that the tests move. */

export const INVITATION = 'une invitation inventée pour les tests'
export const MINUTE = 60_000
export const DAY = 24 * 60 * MINUTE

/** In bytes: a row of a Durable Object holds no more. https://developers.cloudflare.com/durable-objects/platform/limits/ */
const LARGEST_CELL = 2 * 1024 * 1024

export function createStore(): Store {
  const database = new DatabaseSync(':memory:')
  return {
    all<Row>(query: string, ...values: (string | number | null | ArrayBuffer)[]) {
      if (values.some((value) => (typeof value === 'string' ? Buffer.byteLength(value) : value instanceof ArrayBuffer ? value.byteLength : 0) > LARGEST_CELL)) throw new Error('string or blob too big: SQLITE_TOOBIG')
      return database.prepare(query).all(...values.map((value) => (value instanceof ArrayBuffer ? new Uint8Array(value) : value))) as Row[]
    },
    together(work) {
      database.exec('BEGIN')
      try {
        const done = work()
        database.exec('COMMIT')
        return done
      } catch (error) {
        database.exec('ROLLBACK')
        throw error
      }
    },
  }
}

/** The little of KV that the tokens of Claude need. */
function createKv() {
  const kept = new Map<string, { value: string; metadata: unknown }>()
  return {
    async get(key: string) { return JSON.parse(kept.get(key)?.value ?? 'null') as unknown },
    async put(key: string, value: string, { metadata }: { metadata?: unknown } = {}) { kept.set(key, { value, metadata }) },
    async delete(key: string) { kept.delete(key) },
    async list({ prefix }: { prefix: string }) {
      return { keys: [...kept].filter(([name]) => name.startsWith(prefix)).map(([name, { metadata }]) => ({ name, metadata })), list_complete: true }
    },
  }
}

export interface Screen {
  project: string
  session: string
  news: News[]
  isClosed: 'signed-out' | 'gone' | null
}

export function createServer({ hasInvitation = true, hasExamples = false } = {}) {
  let time = Date.UTC(2027, 0, 4, 9)
  const now = () => time
  const screens: Screen[] = []
  const gone: string[] = []

  const account = createAccount({
    store: createStore(), now, wakeAt: () => undefined,
    firstInvitation: hasInvitation ? createHash('sha256').update(INVITATION).digest('hex') : undefined,
  })
  const lazily = <T>(make: (id: string) => T) => {
    const made = new Map<string, T>()
    const at = (id: string) => made.get(id) ?? made.set(id, make(id)).get(id)!
    return Object.assign(at, { erase: (id: string) => { made.delete(id); gone.push(id) }, sleep: () => made.clear() })
  }
  const roomStores = lazily(createStore)
  const open = (project: string) => screens.filter((screen) => screen.project === project && screen.isClosed === null)
  const rooms = lazily((id) => createRoom({
    store: roomStores(id), now, touched: account.projects.touch,
    tell: (news) => { for (const screen of open(id)) screen.news.push(JSON.parse(news)) },
  }))
  const files = lazily((_: string) => {
    const store = createStore()
    return createFiles({ store, pieces: createPieces(store), now, wakeAt: () => undefined })
  })

  // Called directly: only what Cloudflare itself does between the objects is missing.
  const online = {
    account,
    hasExamples,
    room: (id: string) => ({
      ...rooms(id),
      async live(_: Request, session: string, since: number) {
        const missed = rooms(id).since(since)
        screens.push({ project: id, session, news: missed ? [JSON.parse(missed)] : [], isClosed: null })
        return new Response(null)
      },
      async close(session: string | null, reason: 'signed-out' | 'gone') {
        for (const screen of open(id)) if (session === null || screen.session === session) screen.isClosed = reason
      },
    }),
    files: (id: string) => ({
      ...files(id),
      copyOf: (project: string) => files(id).copy(rooms(project) as never),
      copyFrom: (project: string) => files(id).copyFrom(files(project) as never),
    }),
  } as unknown as Online

  const claude = createConnector({ store: createStore(), now, online })
  const tokens = createKv()
  const env = { OAUTH_KV: tokens } as unknown as AccessEnv
  const access = createAccess(() => claude as unknown as Far<Connector>)
  Object.assign(online, {
    claude,
    access: {
      entrance: (origin, query) => access.entrance(origin, query, env),
      letIn: (origin, query, source) => access.letIn(origin, query, source, env),
      disconnect: (origin, connection) => access.disconnect(origin, connection, env),
      disconnectAll: (origin) => access.disconnectAll(origin, env),
    },
  } satisfies { claude: Connector; access: Online['access'] })

  return {
    answer: async (request: Request) => await access.fetch(request, env, {} as never) ?? routeTo(request, online),
    online,
    claude,
    /** What is kept of the tokens of Claude. */
    tokens,
    screens,
    wait(duration: number) { time += duration },
    now,
    /** The projects are forgotten from the memory, and read again from what was written. */
    sleep() { rooms.sleep() },
    /** What the alarm of the account does. */
    sweep() {
      for (const id of account.projects.over()) {
        files.erase(id)
        rooms.erase(id)
        claude.forget(id)
        account.forget(id)
      }
    },
    gone,
  }
}

export type Server = ReturnType<typeof createServer>

/**
 * A browser at one address, with its cookie. `answer` is the server of the tests, or `fetch` for a real one.
 * Its page knows the format `knows` of the project, the present one unless it is a page of before, which says nothing: null.
 */
export function createBrowser({ answer: respond }: { answer(request: Request): Promise<Response> }, { origin = 'https://app.example.org', address = '192.0.2.1', knows = VERSION as number | null } = {}) {
  let cookie: string | null = null

  async function send(what: string, body?: unknown, headers: Record<string, string> = {}): Promise<Response> {
    const [method, path] = what.split(' ') as [string, string]
    const isBytes = body instanceof Uint8Array
    const answer = await respond(new Request(`${origin}${path}`, {
      method,
      headers: { 'CF-Connecting-IP': address, ...(knows !== null && { [FORMAT.header]: String(knows) }), ...(method !== 'GET' && { Origin: origin }), ...(cookie !== null && { Cookie: `other=1; __Host-session=${cookie}` }), ...headers },
      ...(body !== undefined && { body: isBytes ? (body as Uint8Array<ArrayBuffer>) : typeof body === 'string' ? body : JSON.stringify(body) }),
    }))
    const given = answer.headers.get('Set-Cookie')
    if (given) cookie = /^__Host-session=([^;]*)/.exec(given)![1] || null
    return answer
  }

  /** What the address gives, or the refusal. */
  const ask = async <T = Problem>(what: string, body?: unknown, headers?: Record<string, string>): Promise<T> => (await send(what, body, headers)).json() as Promise<T>

  return {
    send,
    ask,
    get cookie() { return cookie },
    set cookie(value: string | null) { cookie = value },
    async register(ticket: { invitation?: string }, passkey: Passkey = createPasskey(), name = 'iPad') {
      const options = await ask<Options & Problem>('POST /api/register/options', ticket)
      if (options.code) return options as Problem & { codes?: undefined }
      return ask<Problem & { codes?: string[] | null }>('POST /api/register', { ...ticket, name, response: passkey.make(options, origin) })
    },
    async signIn(passkey: Passkey) {
      return send('POST /api/sign-in', { response: passkey.answer(await ask<Options>('POST /api/sign-in/options'), origin) })
    },
  }
}

export type Browser = ReturnType<typeof createBrowser>

/** A server whose architect is signed in on an iPad. */
export async function signedIn() {
  const server = createServer()
  const iPad = createBrowser(server)
  const passkey = createPasskey()
  const { codes } = await iPad.register({ invitation: INVITATION }, passkey)
  return { server, iPad, passkey, codes: codes! }
}

/** Puts a project on the server under a new identifier. */
export async function put(browser: Browser, project: Project, views: Views = []): Promise<string> {
  const id = crypto.randomUUID()
  await browser.ask(`PUT /api/projects/${id}`, { project: { ...project, id }, views })
  return id
}
