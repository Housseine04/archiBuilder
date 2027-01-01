import { createStore, type Store } from '../app/store'
import type { Id, Project } from '../core/types'
import { createAccount, type Account, type Passkeys } from './account'
import { isRefused, Refused, type Client } from './api'
import { createConnection, type Connection, type Signals } from './connection'
import type { Copies } from './copies'
import { createFiles, type Files } from './files'
import { createLine, type Line } from './line'
import type { Socket } from './live'
import type { ProjectCard, Storage, Views } from './types'

export interface OnlineState {
  cards: readonly ProjectCard[]
  /** Null until the server said it. */
  storage: Storage | null
  /** The projects that can be shown without a connection. */
  offline: ReadonlySet<Id>
  /** Those with changes that are not online: on their way, or refused. */
  left: ReadonlySet<Id>
}

/** Everything that the screens need of the server. */
export interface Online {
  client: Client
  account: Account
  connection: Connection
  files: Files
  state: Store<OnlineState>
  /** Asks who is signed in and what is online. Never fails: what this device knows stays. */
  refresh(): Promise<void>
  /** As it was when it was last seen here, or null when it never was. */
  picture(id: Id): Promise<Project | null>
  /** Fails when there is no connection and the project was never opened here. */
  open(id: Id): Promise<Line>
  /** Puts a project of this device online, and keeps a copy here. */
  bring(project: Project, views: Views): Promise<void>
  change(id: Id, to: { name?: string; isArchived?: boolean }): Promise<void>
  duplicate(id: Id, name: string): Promise<void>
  remove(id: Id): Promise<void>
  takeBack(id: Id): Promise<void>
  /** Takes back the last step without opening the project: the way out when it can no longer be shown. Fails when it is no longer at this version. */
  undo(id: Id, version: number): Promise<void>
  /** Changes that would be lost by signing out. */
  countWaiting(): Promise<number>
  /** Nothing of the account stays on this device. */
  signOut(): Promise<void>
}

export interface OnlineOutside {
  client: Client
  passkeys: Passkeys
  copies: Copies
  signals: Signals
  socket(project: Id, since: number): Socket
}

const NOTHING: OnlineState = { cards: [], storage: null, offline: new Set(), left: new Set() }

export function createOnline({ client: { ask: askServer }, passkeys, copies, signals, socket }: OnlineOutside): Online {
  const client: Client = {
    ask: (what, ...order) => askServer(what, ...order).catch((error: unknown) => {
      if (isRefused(error, 'signed-out')) account.expired()
      throw error
    }),
  }
  const { ask } = client
  const state = createStore(NOTHING)
  const account = createAccount(client, passkeys, copies)
  // Whatever it answers, the server is there.
  const connection = createConnection(() => account.refresh().catch((error: unknown) => { if (!(error instanceof Refused)) throw error }), signals)
  const lines = new Set<Line>()
  const isIn = () => account.state.get().me?.isSignedIn === true

  async function noteKept() {
    const ids = await copies.ids().catch(() => [])
    const waiting = await Promise.all(ids.map((id) => copies.waiting(id).catch(() => [])))
    state.set({ offline: new Set(ids), left: new Set(ids.filter((_, index) => waiting[index]!.length > 0)) })
  }

  function know(cards: readonly ProjectCard[]) {
    state.set({ cards })
    void copies.keepCards(cards).catch(() => undefined)
  }
  let puts = 0
  function put(card: ProjectCard) {
    puts++
    know([...state.get().cards.filter(({ id }) => id !== card.id), card])
  }

  let listing: Promise<void> | null = null
  let isSendingLeft = false
  const list = () => (listing ??= readList().finally(() => { listing = null }))

  async function readList(): Promise<void> {
    if (!isIn()) return
    try {
      const before = puts
      const { projects, storage } = await ask('GET /api/projects')
      // This answer may not have what changed in the meantime.
      if (puts !== before) return await readList()
      know(projects)
      state.set({ storage })
      const ids = new Set(projects.map(({ id }) => id))
      for (const id of await copies.ids()) if (!ids.has(id)) await copies.forgetProject(id)
      await noteKept()
      void sendLeft().catch(() => undefined)
    } catch (error) {
      if (!(error instanceof Refused)) connection.failed()
    }
  }

  /** What a closed project still had to send leaves without waiting for the architect to open it again. */
  async function sendLeft() {
    if (isSendingLeft) return
    isSendingLeft = true
    let isSent = false
    try {
      for (const id of state.get().left) if (await sendLeftOf(id)) isSent = true
    } finally { isSendingLeft = false }
    // The list shows what these changes made of the projects, such as another name.
    if (isSent) await list()
  }

  /** Gives true once nothing waits any more. */
  async function sendLeftOf(id: Id): Promise<boolean> {
    if ((await copies.waiting(id)).every(({ reason }) => reason !== null) || [...lines].some((line) => line.id === id)) return false
    const line = await open(id)
    await new Promise<void>((resolve) => {
      const look = () => {
        const { waiting, end } = line.state.get()
        if (waiting > 0 && !end && !connection.state.get().isLost) return
        for (const off of offs) off()
        resolve()
      }
      const offs = [line.state.subscribe(look), connection.state.subscribe(look)]
      look()
    })
    line.dispose()
    return line.state.get().waiting === 0
  }

  async function open(id: Id): Promise<Line> {
    const [kept, left] = await Promise.all([copies.project(id).catch(() => undefined), copies.waiting(id).catch(() => [])])
    const opened = kept ?? await ask('GET /api/projects/:id', { at: { id } })
    const line = createLine(id, opened, left, {
      send: (change) => ask('POST /api/projects/:id/changes', { at: { id }, body: change }),
      read: () => ask('GET /api/projects/:id', { at: { id } }),
      open: (since) => socket(id, since),
      copies, connection, signals,
      onEnd(why) {
        if (why === 'signed-out') account.expired()
        else void list()
      },
    })
    lines.add(line)
    void noteKept()
    return {
      ...line,
      dispose() {
        lines.delete(line)
        line.dispose()
        void noteKept()
      },
    }
  }

  async function keepCopy(id: Id) {
    await copies.keepProject(id, await ask('GET /api/projects/:id', { at: { id } }))
    await noteKept()
  }

  connection.onBack(() => void list())
  // An iPad keeps the app open for days, while another device changes the list.
  signals.onChange(() => { if (!signals.isHidden() && !connection.state.get().isLost) void list() })
  let wasIn = false
  account.state.subscribe(() => {
    const now = isIn()
    if (now && !wasIn) {
      for (const line of lines) line.resume()
      void list()
    }
    wasIn = now
  })

  return {
    client, account, connection, state, open,
    files: createFiles(client, copies, connection),
    async refresh() {
      if (state.get().cards.length === 0) {
        state.set({ cards: await copies.cards().catch(() => []) })
        await noteKept()
      }
      await account.refresh().catch((error: unknown) => { if (!(error instanceof Refused)) connection.failed() })
      await list()
    },
    picture: async (id) => (await copies.project(id).catch(() => undefined))?.project ?? null,
    async bring(project, views) {
      put(await ask('PUT /api/projects/:id', { at: { id: project.id }, body: { project, views } }))
      // It was there without a connection until now, and stays so.
      await keepCopy(project.id).catch(() => undefined)
    },
    async change(id, to) { put(await ask('PATCH /api/projects/:id', { at: { id }, body: to })) },
    async duplicate(id, name) { put(await ask('POST /api/projects/:id/duplicate', { at: { id }, body: { id: crypto.randomUUID(), name } })) },
    async remove(id) { put(await ask('DELETE /api/projects/:id', { at: { id } })) },
    async takeBack(id) { put(await ask('POST /api/projects/:id/back', { at: { id } })) },
    async undo(id, version) {
      await ask('POST /api/projects/:id/changes', { at: { id }, body: { id: crypto.randomUUID(), base: version, operation: { do: 'undo' } } })
      if (state.get().offline.has(id)) await keepCopy(id).catch(() => undefined)
      await list()
    },
    countWaiting: () => copies.countWaiting().catch(() => 0),
    async signOut() {
      await ask('POST /api/sign-out')
      account.expired()
      await copies.clear()
      state.set(NOTHING)
    },
  }
}
