export type Cell = string | number | null | ArrayBuffer

/** The database of one object. Every call ends before the next one starts, so that nothing can come in between. */
export interface Store {
  /** The rows that a query gives. */
  all<Row>(query: string, ...values: Cell[]): Row[]
  /** All of it is done, or nothing. */
  together<T>(work: () => T): T
}

/** In characters. Far below the largest row, even when each of them takes three bytes. */
export const PART = 500_000

/** Texts of any length, cut in rows. */
export function createTexts(store: Store) {
  store.all('CREATE TABLE IF NOT EXISTS texts (key TEXT, n INTEGER, part TEXT, PRIMARY KEY (key, n)) WITHOUT ROWID')
  const remove = (key: string) => { store.all('DELETE FROM texts WHERE key = ?', key) }
  return {
    write(key: string, text: string) {
      remove(key)
      for (let n = 0, from = 0, to; from < text.length; n++, from = to) {
        // The two halves of a character such as an emoji stay together: alone, neither can be kept.
        to = from + PART - Number(/[\ud800-\udbff]/.test(text.charAt(from + PART - 1)))
        store.all('INSERT INTO texts VALUES (?, ?, ?)', key, n, text.slice(from, to))
      }
    },
    read: (key: string): string | null =>
      store.all<{ part: string }>('SELECT part FROM texts WHERE key = ? ORDER BY n', key).map(({ part }) => part).join('') || null,
    remove,
  }
}

/** Single values under a name. */
export function createFacts(store: Store) {
  store.all('CREATE TABLE IF NOT EXISTS facts (name TEXT PRIMARY KEY, value) WITHOUT ROWID')
  return {
    read: <T extends string | number>(name: string): T | null => store.all<{ value: T }>('SELECT value FROM facts WHERE name = ?', name)[0]?.value ?? null,
    write(name: string, value: string | number) { store.all('INSERT OR REPLACE INTO facts VALUES (?, ?)', name, value) },
    remove(name: string) { store.all('DELETE FROM facts WHERE name = ?', name) },
  }
}
