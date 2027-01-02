import { DurableObject } from 'cloudflare:workers'
import type { Stored } from '../hosting/site'
import { LIVE } from '../src/online/types'
import { createAccount } from './account/account'
import { createAccess, type AccessEnv } from './connector/access'
import { createConnector, type Connector } from './connector/connector'
import { createFiles } from './files/files'
import { createPieces } from './files/pieces'
import type { Far, Online } from './online'
import { createRoom } from './project/room'
import { opened, replyOf, type Reply } from './refusal'
import type { Cell, Store } from './store'

/** The objects of Cloudflare around the account, each project and its files. What they do is written elsewhere, without Cloudflare. */

export interface Env extends AccessEnv {
  ACCOUNT: DurableObjectNamespace<AccountObject>
  PROJECTS: DurableObjectNamespace<ProjectObject>
  FILES: DurableObjectNamespace<FilesObject>
  CLAUDE: DurableObjectNamespace<ClaudeObject>
  /** The files of the app, kept beside the program. */
  SITE: Stored
  /** SHA-256 of the first invitation, in hexadecimal. Without it nobody can register. */
  INVITATION?: string
  /** Set on the test address alone: the app then opens with its invented examples, without asking to sign in first. */
  EXAMPLES?: string
}

const storeOf = ({ storage }: DurableObjectState): Store => ({
  all: <Row>(query: string, ...values: Cell[]) => storage.sql.exec(query, ...values).toArray() as Row[],
  together: (work) => storage.transactionSync(work),
})

/** An object that holds something, made again after everything in it was erased. */
abstract class Holder<T extends object> extends DurableObject<Env> {
  #held: T | null = null

  protected abstract make(store: Store): T

  protected get held(): T {
    return (this.#held ??= this.make(storeOf(this.ctx)))
  }

  /** `path` is the name of a function, such as `projects.card`. */
  call(path: string, given: unknown[]): Promise<Reply<unknown>> {
    return replyOf(() => {
      const names = path.split('.')
      const name = names.pop()!
      const owner = names.reduce<unknown>((inside, part) => (inside as Record<string, unknown>)[part], this.held)
      return (owner as Record<string, (...given: unknown[]) => unknown>)[name]!(...given)
    })
  }

  async erase(): Promise<void> {
    this.#held = null
    await this.ctx.storage.deleteAlarm()
    await this.ctx.storage.deleteAll()
  }

  /** The object is woken at the earliest of the times asked. */
  protected wakeAt(time: number) {
    const { storage } = this.ctx
    this.ctx.waitUntil(storage.getAlarm().then((set) => (set === null || set > time ? storage.setAlarm(time) : undefined)))
  }
}

export class AccountObject extends Holder<ReturnType<typeof createAccount>> {
  protected make(store: Store) {
    return createAccount({ store, now: Date.now, firstInvitation: this.env.INVITATION, wakeAt: (time) => this.wakeAt(time) })
  }

  /** Projects whose time to be taken back is over are erased for good. */
  override async alarm(): Promise<void> {
    const { projects, forget } = this.held
    const online = onlineOf(this.env)
    for (const id of projects.over()) {
      await online.files(id).erase()
      await online.room(id).erase()
      await online.claude.forget(id)
      forget(id)
    }
    const next = projects.nextEnd()
    if (next !== null) await this.ctx.storage.setAlarm(next)
  }
}

export class ProjectObject extends Holder<ReturnType<typeof createRoom>> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(LIVE.ping, LIVE.pong))
  }

  protected make(store: Store) {
    return createRoom({
      store,
      now: Date.now,
      tell: (news) => {
        for (const screen of this.ctx.getWebSockets()) send(screen, news)
      },
      touched: (id, name) => this.ctx.waitUntil(onlineOf(this.env).account.projects.touch(id, name)),
    })
  }

  /** Opens the live channel of a screen. The object can sleep while the channel stays open. */
  override async fetch(request: Request): Promise<Response> {
    const { searchParams } = new URL(request.url)
    const session = searchParams.get('session')!
    const { 0: client, 1: screen } = new WebSocketPair()
    this.ctx.acceptWebSocket(screen, [session])
    // The session may have ended while this was under way.
    if (await onlineOf(this.env).account.hasSession(session)) {
      const news = this.held.since(Number(searchParams.get('since')))
      if (news) send(screen, news)
    } else {
      screen.close(LIVE.signedOut)
    }
    return new Response(null, { status: 101, webSocket: client })
  }

  /** Nothing is asked here but "ping", which is answered without waking the object. */
  override webSocketMessage(): void {}

  close(session: string | null, reason: 'signed-out' | 'gone'): void {
    for (const screen of this.ctx.getWebSockets(session ?? undefined)) screen.close(reason === 'gone' ? LIVE.gone : LIVE.signedOut)
  }
}

export class FilesObject extends Holder<ReturnType<typeof createFiles>> {
  protected make(store: Store) {
    return createFiles({ store, pieces: createPieces(store), now: Date.now, wakeAt: (time) => this.wakeAt(time) })
  }

  copyOf(project: string) {
    return replyOf(() => this.held.copy(onlineOf(this.env).room(project)))
  }

  copyFrom(project: string) {
    return replyOf(() => this.held.copyFrom(onlineOf(this.env).files(project)))
  }

  override async alarm(): Promise<void> {
    const next = await this.held.sweep()
    if (next !== null) await this.ctx.storage.setAlarm(next)
    await onlineOf(this.env).account.projects.setUsed(this.ctx.id.name!, this.held.used())
  }
}

export class ClaudeObject extends Holder<Connector> {
  protected make(store: Store) {
    return createConnector({ store, now: Date.now, online: onlineOf(this.env) })
  }
}

/** A screen that is just leaving refuses what it is sent. */
function send(screen: WebSocket, text: string) {
  try {
    screen.send(text)
  } catch {
    screen.close()
  }
}

type Call = (path: string, given: unknown[]) => Promise<Reply<unknown>>

/** The functions of another object, called as if they were here. */
const far = (call: Call, path: string[] = []): unknown => new Proxy(() => undefined, {
  // Something that has a `then` would be waited for.
  get: (_, name) => (typeof name === 'symbol' || name === 'then' ? undefined : far(call, [...path, name])),
  apply: async (_, __, given: unknown[]) => opened(await call(path.join('.'), given)),
})

const stubOf = <T extends Rpc.DurableObjectBranded>(objects: DurableObjectNamespace<T>, name: string) => {
  const stub = objects.get(objects.idFromName(name))
  return { stub, functions: far((path, given) => (stub as unknown as { call: Call }).call(path, given)) }
}

const claudeOf = (env: Env) => stubOf(env.CLAUDE, 'claude').functions as Far<Connector>

export const claudeAccess = createAccess(claudeOf)

export function onlineOf(env: Env): Online {
  return {
    hasExamples: Boolean(env.EXAMPLES),
    claude: claudeOf(env),
    access: {
      entrance: (origin, query) => claudeAccess.entrance(origin, query, env),
      letIn: (origin, query, source) => claudeAccess.letIn(origin, query, source, env),
      disconnect: (origin, connection) => claudeAccess.disconnect(origin, connection, env),
      disconnectAll: (origin) => claudeAccess.disconnectAll(origin, env),
    },
    account: stubOf(env.ACCOUNT, 'account').functions as Far<ReturnType<typeof createAccount>>,
    room(id) {
      const { stub, functions } = stubOf(env.PROJECTS, id)
      const extras = {
        live: (request: Request, session: string, since: number) =>
          stub.fetch(`https://room/?session=${session}&since=${since}`, { headers: { Upgrade: request.headers.get('Upgrade')! } }),
        close: (session: string | null, reason: 'signed-out' | 'gone') => stub.close(session, reason),
        erase: () => stub.erase(),
      }
      return withExtras(functions, extras) as ReturnType<Online['room']>
    },
    files(id) {
      const { stub, functions } = stubOf(env.FILES, id)
      const extras = {
        copyOf: async (project: string) => opened((await stub.copyOf(project)) as Reply<unknown>),
        copyFrom: async (project: string) => opened((await stub.copyFrom(project)) as Reply<unknown>),
        erase: () => stub.erase(),
      }
      return withExtras(functions, extras) as ReturnType<Online['files']>
    },
  }
}

const withExtras = (functions: unknown, extras: object) => new Proxy(extras, {
  get: (_, name) => (Object.hasOwn(extras, name) ? extras[name as keyof typeof extras] : (functions as Record<string | symbol, unknown>)[name]),
})
