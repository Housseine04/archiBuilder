import type { Command, Id, Project } from '../../core/types'
import { propose, recorded, type KeptReading, type Part } from '../../reading'
import type { ClaudeAccount, ReadingApi, SheetState, Taken, Work } from '../../reading/exchange'
import { createStore, type Store } from '../store'
import { refused } from './refused'

/** Where the readings of one project are kept, and how Claude gets its work. */
export interface ReadingHome {
  all(): Promise<SheetState[]>
  /** New pictures for a sheet: what was read on the earlier ones is forgotten, and the building stays as it is. */
  prepare(sheet: Id, parts: Part[]): Promise<void>
  send(sheet: Id, n: number, picture: Blob): Promise<void>
  /** Lines that the architect pasted. Fails with a reason in French. */
  paste(sheet: Id, lines: string): Promise<Taken>
  /** Puts in the project what the kept readings give now, once a sheet is named or placed. */
  again(): Promise<void>
  /** Null on a project that is only on this device: Claude cannot reach it, and everything goes by copy and paste. */
  claude: ClaudeDoor | null
}

export interface ClaudeDoor {
  account(): Promise<ClaudeAccount>
  disconnect(connection: Id): Promise<void>
  start(sheets: Id[]): Promise<Work>
  startChange(): Promise<Work>
}

/** `client.ask` of src/online: `client.ask as Ask`, once its `Api` extends `ReadingApi`. */
export type Ask = <K extends keyof ReadingApi>(what: K, order: { at: Record<string, string>; body?: ReadingApi[K]['takes'] }) => Promise<ReadingApi[K]['gives']>

/** An online project: the server keeps the readings and makes the changes. They come back like those of another screen. */
export function onlineHome(ask: Ask, id: Id): ReadingHome {
  return {
    all: () => ask('GET /api/projects/:id/readings', { at: { id } }),
    async prepare(sheet, parts) { await ask('PUT /api/projects/:id/readings/:sheet', { at: { id, sheet }, body: { parts } }) },
    async send(sheet, n, picture) { await ask('PUT /api/projects/:id/readings/:sheet/pictures/:n', { at: { id, sheet, n: String(n) }, body: picture }) },
    paste: (sheet, lines) => ask('POST /api/projects/:id/readings/:sheet', { at: { id, sheet }, body: { lines } }),
    async again() { await ask('POST /api/projects/:id/readings', { at: { id } }) },
    claude: {
      account: () => ask('GET /api/claude', { at: {} }),
      async disconnect(connection) { await ask('DELETE /api/claude/connections/:connection', { at: { connection } }) },
      start: (sheets) => ask('POST /api/projects/:id/claude', { at: { id }, body: { kind: 'read', sheets } }),
      startChange: () => ask('POST /api/projects/:id/claude', { at: { id }, body: { kind: 'change' } }),
    },
  }
}

/** Something that this device keeps for a project. */
export interface ReadingShelf {
  read(): Promise<SheetState[]>
  write(states: SheetState[]): Promise<void>
}

/** A project that is only on this device. `run` makes a change in the name of Claude, and gives the reason in French when it is refused. */
export function deviceHome(shelf: ReadingShelf, desk: { project(): Project; run(label: string, commands: Command[]): string | null }, now: () => number = Date.now): ReadingHome {
  const put = async (state: SheetState) => shelf.write([...(await shelf.read()).filter(({ sheet }) => sheet !== state.sheet), state])

  async function again() {
    const states = await shelf.read()
    const { commands, used } = propose(desk.project(), states.flatMap(({ reading }) => reading ?? []))
    if (commands.length === 0) return
    const reason = desk.run('Lecture avec Claude', commands)
    if (reason) throw refused(reason)
    await shelf.write(states.map((state) => (state.reading ? { ...state, reading: withUsed(state.reading, used[state.sheet] ?? []) } : state)))
  }

  return {
    all: shelf.read,
    prepare: (sheet, parts) => put({ sheet, parts, missing: [], reading: null }),
    send: async () => undefined,
    async paste(sheet, lines) {
      const state = (await shelf.read()).find((one) => one.sheet === sheet)
      if (!state) throw refused("Préparez d'abord les images de cette feuille.")
      const made = recorded(state, lines, false, now())
      if (made.refused !== null) throw refused(made.refused)
      await put({ ...state, reading: made.reading })
      await again()
      return { things: made.things, problems: made.problems }
    },
    again,
    claude: null,
  }
}

const withUsed = (reading: KeptReading, more: readonly Id[]): KeptReading => ({ ...reading, used: [...new Set([...reading.used, ...more])] })

export interface ReadingsState {
  /** Null until they are known. */
  sheets: ReadonlyMap<Id, SheetState> | null
  account: ClaudeAccount | null
}

/** What the screens follow: it is asked again after each thing that changes it. */
export interface Readings {
  home: ReadingHome
  state: Store<ReadingsState>
  refresh(): Promise<void>
}

export function createReadings(home: ReadingHome): Readings {
  const state = createStore<ReadingsState>({ sheets: null, account: null })
  return {
    home,
    state,
    async refresh() {
      const [all, account] = await Promise.all([home.all(), home.claude?.account() ?? null])
      state.set({ sheets: new Map(all.map((one) => [one.sheet, one])), account })
    },
  }
}
