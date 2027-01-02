import { createStore, type Store } from '../app/store'
import type { Id, Project } from '../core/types'
import { createAccount, type Account, type Passkeys } from './account'
import { isAway, isRefused, Lost, type Client } from './api'
import { createConnection, type Connection, type Signals } from './connection'
import type { Copies } from './copies'
import { createFiles, type Files } from './files'
import { createLibrary, type Library } from './library'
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
  /** The architect took this device out of the account from another one. What it kept of the account is gone. */
  isTakenOut: boolean
  /** Changes that were still waiting here, and went with it. */
  lost: number
  /** The server said that this page is of before: nothing of a project online is read or changed until the newer version is loaded. */
  isOutdated: boolean
}

/** Everything that the screens need of the server. */
export interface Online {
  client: Client
  account: Account
  connection: Connection
  files: Files
  library: Library
  state: Store<OnlineState>
  /** Asks who is signed in and what is online. Never fails: what this device knows stays. */
  refresh(): Promise<void>
  /** As it was when it was last seen here, or null when it never was. */
  picture(id: Id): Promise<Project | null>
  /** Fails when there is no connection and the project was never opened here. */
  open(id: Id): Promise<Line>
  /** Puts a project online under its identifier, and keeps a copy here. Sent again under the same one, it changes nothing. */
  bring(project: Project, views: Views): Promise<void>
  change(id: Id, to: { name?: string; isArchived?: boolean }): Promise<void>
  duplicate(id: Id, name: string): Promise<void>
  remove(id: Id): Promise<void>
  takeBack(id: Id): Promise<void>
  /** Takes back the last step without opening the project: the way out when it can no longer be shown. Fails when it is no longer at this version. */
  undo(id: Id, version: number): Promise<void>
  /** Done once every change of the open projects is at least kept on this device. */
  settle(): Promise<void>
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
  /** Does one thing at a time over all the tabs of this device. Without it, each tab goes by itself. */
  alone?(work: () => Promise<void>): Promise<void>
}

const NOTHING: Omit<OnlineState, 'isOutdated'> = { cards: [], storage: null, offline: new Set(), left: new Set(), isTakenOut: false, lost: 0 }

export function createOnline({ client: { ask: askServer }, passkeys, copies, signals, socket, alone = (work) => work() }: OnlineOutside): Online {
  const client: Client = {
    ask: (what, ...order) => askServer(what, ...order).catch((error: unknown) => {
      if (isRefused(error, 'signed-out')) expire()
      if (isRefused(error, 'outdated') && !state.get().isOutdated) state.set({ isOutdated: true })
      if (error instanceof Lost) connection.failed()
      throw error
    }),
  }
  const { ask } = client
  const state = createStore<OnlineState>({ ...NOTHING, isOutdated: false })
  const account = createAccount(client, passkeys, copies)
  // A refusal is an answer: the server is there.
  const connection = createConnection(() => account.refresh().catch((error: unknown) => { if (isAway(error)) throw error }), signals)
  const lines = new Set<Line>()
  /** Copies of projects whose end nobody knows, by the project they come from: asked again, the server goes on with the same one. */
  const copying = new Map<Id, Id>()
  /** Projects of the list that the server did not find when their last changes were sent: they are not asked again. */
  const unfound = new Set<Id>()
  const isIn = () => account.state.get().me?.isSignedIn === true
  const library = createLibrary(client, copies, isIn, alone)

  /** The server no longer knows this session, and says whether the architect took this device out. */
  function expire() {
    if (!isIn()) return
    account.expired()
    void account.refresh().catch(() => undefined)
  }

  async function erase() {
    state.set(NOTHING)
    await copies.clear()
  }
  const countWaiting = () => copies.waiting().then((all) => all.length, () => 0)

  function leaveDevice() {
    const isTakenOut = wasHere
    wasHere = false
    void (async () => {
      const lost = await countWaiting()
      await erase().catch(() => undefined)
      state.set({ isTakenOut, lost })
    })()
  }

  async function noteKept() {
    const [ids, waiting] = await Promise.all([copies.ids().catch(() => []), copies.waiting().catch(() => [])])
    state.set({ offline: new Set(ids), left: new Set(waiting.map(({ project }) => project)) })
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
    const before = puts
    const answer = await ask('GET /api/projects').catch((error: unknown) => {
      if (isAway(error)) void connection.check()
      return null
    })
    if (!answer) return
    // This answer may not have what changed in the meantime.
    if (puts !== before) return readList()
    const { projects, storage } = answer
    know(projects)
    state.set({ storage })
    const ids = new Set(projects.map(({ id }) => id))
    for (const [from, copy] of copying) if (ids.has(copy)) copying.delete(from)
    // A browser that refuses its storage keeps no copy: there is then nothing to forget.
    await forgetAllBut(ids).catch(() => undefined)
    await noteKept()
    void sendLeft().catch(() => undefined)
  }

  /** What was deleted for good elsewhere leaves this device too. */
  async function forgetAllBut(ids: ReadonlySet<Id>) {
    for (const id of await copies.ids()) if (!ids.has(id)) await copies.forgetProject(id)
    for (const { id, project } of await copies.waiting()) if (!ids.has(project)) await copies.forgetWaiting(id)
  }

  /** In the bin, a project takes no change. What waits for it stays here in case it is taken back. */
  function canTake(id: Id): boolean {
    const card = state.get().cards.find((one) => one.id === id)
    if (card?.removed) unfound.delete(id)
    return card?.removed === null && !unfound.has(id)
  }

  /** What a closed project still had to send leaves without waiting for the architect to open it again. */
  async function sendLeft() {
    if (isSendingLeft || state.get().isOutdated) return
    isSendingLeft = true
    let isSent = false
    try {
      for (const id of state.get().left) if (canTake(id) && await sendLeftOf(id)) isSent = true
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
    const { waiting, end } = line.state.get()
    if (end === 'gone') unfound.add(id)
    return waiting === 0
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
        if (why === 'signed-out') expire()
        else if (why === 'gone') void list()
      },
    })
    lines.add(line)
    if (account.state.get().me?.isSignedIn === false) line.expire()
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

  const askAgain = () => {
    void list()
    void library.refresh()
  }
  connection.onBack(askAgain)
  // An iPad keeps the app open for days, while another device changes the list.
  signals.onChange(() => { if (!signals.isHidden() && !connection.state.get().isLost) askAgain() })
  let wasIn = false
  /** Signed in on this device, until it is said to have been taken out. */
  let wasHere = false
  account.state.subscribe(() => {
    const now = isIn()
    wasHere ||= now
    const { me } = account.state.get()
    if (me?.isSignedIn === false && me.isRemoved) leaveDevice()
    if (me?.isSignedIn === false) for (const line of lines) line.expire()
    if (now && !wasIn) {
      for (const line of lines) line.resume()
      askAgain()
    }
    wasIn = now
  })

  return {
    client, account, connection, state, open, library,
    files: createFiles(client, copies, connection),
    async refresh() {
      if (state.get().cards.length === 0) {
        state.set({ cards: await copies.cards().catch(() => []) })
        await noteKept()
      }
      await account.refresh().catch((error: unknown) => { if (isAway(error)) connection.failed() })
      await list()
    },
    picture: async (id) => (await copies.project(id).catch(() => undefined))?.project ?? null,
    async bring(project, views) {
      const { id } = project
      put(await ask('PUT /api/projects/:id', { at: { id }, body: { project, views } }))
      // It was there without a connection until now, and stays so.
      await keepCopy(id).catch(() => undefined)
    },
    async change(id, to) { put(await ask('PATCH /api/projects/:id', { at: { id }, body: to })) },
    async duplicate(id, name) {
      const copy = copying.get(id) ?? crypto.randomUUID()
      copying.set(id, copy)
      const made = await ask('POST /api/projects/:id/duplicate', { at: { id }, body: { id: copy, name } }).catch((error: unknown) => {
        if (!isAway(error)) copying.delete(id)
        throw error
      })
      copying.delete(id)
      put(made)
    },
    async remove(id) { put(await ask('DELETE /api/projects/:id', { at: { id } })) },
    async takeBack(id) {
      put(await ask('POST /api/projects/:id/back', { at: { id } }))
      unfound.delete(id)
      void sendLeft().catch(() => undefined)
    },
    async undo(id, version) {
      await ask('POST /api/projects/:id/changes', { at: { id }, body: { id: crypto.randomUUID(), base: version, operation: { do: 'undo' } } })
      if (state.get().offline.has(id)) await keepCopy(id).catch(() => undefined)
      await list()
    },
    settle: async () => { await Promise.all([...lines].map((line) => line.settle())) },
    countWaiting,
    async signOut() {
      // Out already, such as when the answer to the first time was lost.
      await ask('POST /api/sign-out').catch((error: unknown) => { if (!isRefused(error, 'signed-out')) throw error })
      account.expired()
      await erase()
    },
  }
}
