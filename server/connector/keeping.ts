import type { Id } from '../../src/core/types'
import { newCode } from '../../src/reading/codes'
import type { Connection, SheetState } from '../../src/reading/exchange'
import type { KeptReading, Part } from '../../src/reading/types'
import type { Source } from '../account/account'
import { ATTEMPTS, DAY } from '../limits'
import type { Store } from '../store'

/** What the connector of Claude keeps beside the projects: who was let in, the lines given to Claude, the prepared pictures and the readings. */

/** How long a line that the architect copied can be used. A reading stopped by the limit of a plan goes on later. */
const WORK_LASTS = 14 * DAY
const CODE_LENGTH = 6
/** `used` is written once in this time at most. */
const USED_EVERY = 60 * 60_000

/** What a line lets Claude do. A line for reading changes nothing else, whatever a sheet says. */
export interface Errand {
  code: string
  project: Id
  kind: 'read' | 'change'
  /** In the order in which Claude counts them, from 1. */
  sheets: Id[]
  ends: number
}

/** A connection, and where the architect let it in from. */
export type Kept = Connection & Source

interface SheetRow { sheet: Id; parts: string; lines: string | null; at: number | null; used: string }

export function createKeeping(store: Store, now: () => number) {
  store.all('CREATE TABLE IF NOT EXISTS connections (id TEXT PRIMARY KEY, name TEXT, device_name TEXT, since INTEGER, used INTEGER, owner INTEGER, session TEXT, device TEXT) WITHOUT ROWID')
  store.all('CREATE TABLE IF NOT EXISTS errands (code TEXT PRIMARY KEY, project TEXT, kind TEXT, sheets TEXT, ends INTEGER) WITHOUT ROWID')
  store.all('CREATE TABLE IF NOT EXISTS requests (code TEXT, text TEXT, id TEXT, PRIMARY KEY (code, text)) WITHOUT ROWID')
  store.all('CREATE TABLE IF NOT EXISTS saves (code TEXT PRIMARY KEY, count INTEGER) WITHOUT ROWID')
  store.all('CREATE TABLE IF NOT EXISTS wrong (connection TEXT PRIMARY KEY, count INTEGER, since INTEGER) WITHOUT ROWID')
  store.all('CREATE TABLE IF NOT EXISTS sheets (project TEXT, sheet TEXT, parts TEXT, lines TEXT, at INTEGER, used TEXT, PRIMARY KEY (project, sheet)) WITHOUT ROWID')
  store.all('CREATE TABLE IF NOT EXISTS pictures (project TEXT, sheet TEXT, n INTEGER, bytes BLOB, PRIMARY KEY (project, sheet, n))')

  const readingOf = ({ sheet, parts, lines, at, used }: SheetRow): KeptReading | null =>
    (lines === null ? null : { sheet, lines, parts: JSON.parse(parts) as Part[], at: at!, used: JSON.parse(used) as Id[] })
  const stateOf = (project: Id, row: SheetRow): SheetState => {
    const parts = JSON.parse(row.parts) as Part[]
    const here = new Set(store.all<{ n: number }>('SELECT n FROM pictures WHERE project = ? AND sheet = ?', project, row.sheet).map(({ n }) => n))
    return { sheet: row.sheet, parts, missing: parts.flatMap((_, n) => (here.has(n) ? [] : [n])), reading: readingOf(row) }
  }

  /** How many wrong codes in the pause that is running, and since when. */
  const wrongOf = (connection: Id): { count: number; since: number } =>
    store.all<{ count: number; since: number }>('SELECT count, since FROM wrong WHERE connection = ? AND since > ?', connection, now() - ATTEMPTS.pause)[0] ?? { count: 0, since: now() }

  return {
    connections: {
      add({ id, name, from, owner, session, device }: Omit<Kept, 'since' | 'used'>) { store.all('INSERT INTO connections VALUES (?, ?, ?, ?, NULL, ?, ?, ?)', id, name, from, now(), owner, session, device) },
      all: (): Kept[] => store.all<Kept>('SELECT id, name, device_name AS "from", since, used, owner, session, device FROM connections ORDER BY since'),
      use({ id, used }: Kept) { if (now() - (used ?? 0) > USED_EVERY) store.all('UPDATE connections SET used = ? WHERE id = ?', now(), id) },
      end(id: Id): boolean {
        store.all('DELETE FROM wrong WHERE connection = ?', id)
        return store.all('DELETE FROM connections WHERE id = ? RETURNING id', id).length > 0
      },
      /** Another architect took over. The lines given to the Claude of the earlier one end too. */
      endAll() { for (const table of ['connections', 'errands', 'requests', 'saves', 'wrong']) store.all(`DELETE FROM ${table}`) },
    },

    /**
     * Codes that did not fit, by connection. They are written down, unlike the attempts to sign in: the object forgets its memory
     * whenever it sleeps, a code is short, and only a connection that the architect let in can have one written.
     */
    wrong: {
      of: wrongOf,
      add(connection: Id) {
        const { count, since } = wrongOf(connection)
        store.all('INSERT OR REPLACE INTO wrong VALUES (?, ?, ?)', connection, count + 1, since)
      },
    },

    errands: {
      add(project: Id, kind: Errand['kind'], sheets: Id[]): Errand {
        for (const table of ['requests', 'saves']) store.all(`DELETE FROM ${table} WHERE code IN (SELECT code FROM errands WHERE ends < ?)`, now())
        store.all('DELETE FROM errands WHERE ends < ?', now())
        const errand = { code: newCode(CODE_LENGTH), project, kind, sheets, ends: now() + WORK_LASTS }
        store.all('INSERT INTO errands VALUES (?, ?, ?, ?, ?)', errand.code, project, kind, JSON.stringify(sheets), errand.ends)
        return errand
      },
      find(code: string): Errand | null {
        const [row] = store.all<Omit<Errand, 'sheets'> & { sheets: string }>('SELECT * FROM errands WHERE code = ? AND ends > ?', code, now())
        return row ? { ...row, sheets: JSON.parse(row.sheets) as Id[] } : null
      },
      /** What was asked in the same words in one conversation is one step to undo. */
      request(code: string, text: string): Id {
        store.all('INSERT OR IGNORE INTO requests VALUES (?, ?, ?)', code, text, crypto.randomUUID())
        return store.all<{ id: Id }>('SELECT id FROM requests WHERE code = ? AND text = ?', code, text)[0]!.id
      },
      /** One more time that something is saved with this code: false when it has served as many times as it may. */
      save(code: string, most: number): boolean {
        store.all('INSERT OR IGNORE INTO saves VALUES (?, 0)', code)
        return store.all('UPDATE saves SET count = count + 1 WHERE code = ? AND count < ? RETURNING count', code, most).length > 0
      },
      /** Nothing was saved after all. */
      unsaved(code: string) { store.all('UPDATE saves SET count = count - 1 WHERE code = ?', code) },
    },

    sheets: {
      all: (project: Id): SheetState[] => store.all<SheetRow>('SELECT * FROM sheets WHERE project = ? ORDER BY sheet', project).map((row) => stateOf(project, row)),
      find(project: Id, sheet: Id): SheetState | null {
        const [row] = store.all<SheetRow>('SELECT * FROM sheets WHERE project = ? AND sheet = ?', project, sheet)
        return row ? stateOf(project, row) : null
      },
      /** The sheet will be read, or read again: the pictures have new codes. */
      prepare(project: Id, sheet: Id, parts: Part[]) {
        store.together(() => {
          store.all('DELETE FROM pictures WHERE project = ? AND sheet = ?', project, sheet)
          store.all("INSERT OR REPLACE INTO sheets VALUES (?, ?, ?, NULL, NULL, '[]')", project, sheet, JSON.stringify(parts))
        })
      },
      read(project: Id, sheet: Id, lines: string) { store.all('UPDATE sheets SET lines = ?, at = ? WHERE project = ? AND sheet = ?', lines, now(), project, sheet) },
      use(project: Id, used: Record<Id, Id[]>) {
        for (const [sheet, things] of Object.entries(used)) {
          const [row] = store.all<SheetRow>('SELECT * FROM sheets WHERE project = ? AND sheet = ?', project, sheet)
          if (row) store.all('UPDATE sheets SET used = ? WHERE project = ? AND sheet = ?', JSON.stringify([...new Set([...JSON.parse(row.used) as Id[], ...things])]), project, sheet)
        }
      },
      /** What was read, without the pictures: they are made again when a sheet is read again. */
      copy(from: Id, to: Id) { store.all('INSERT OR IGNORE INTO sheets SELECT ?, sheet, parts, lines, at, used FROM sheets WHERE project = ? AND lines IS NOT NULL', to, from) },
      forget(project: Id, sheet: Id) {
        for (const table of ['pictures', 'sheets']) store.all(`DELETE FROM ${table} WHERE project = ? AND sheet = ?`, project, sheet)
      },
    },

    pictures: {
      put(project: Id, sheet: Id, n: number, bytes: ArrayBuffer) { store.all('INSERT OR REPLACE INTO pictures VALUES (?, ?, ?, ?)', project, sheet, n, bytes) },
      read: (project: Id, sheet: Id, n: number): Uint8Array | null => {
        const [row] = store.all<{ bytes: ArrayBuffer }>('SELECT bytes FROM pictures WHERE project = ? AND sheet = ? AND n = ?', project, sheet, n)
        return row ? new Uint8Array(row.bytes) : null
      },
    },

    /** The project is gone for good. */
    forget(project: Id) {
      for (const table of ['requests', 'saves']) store.all(`DELETE FROM ${table} WHERE code IN (SELECT code FROM errands WHERE project = ?)`, project)
      for (const table of ['errands', 'pictures', 'sheets']) store.all(`DELETE FROM ${table} WHERE project = ?`, project)
    },
  }
}

export type Keeping = ReturnType<typeof createKeeping>
