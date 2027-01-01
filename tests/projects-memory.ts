import type { Database, Kept, Mine, Tables } from '../src/app/keep'
import { placeOf } from '../src/app/keep'
import { createShelf, readAll } from '../src/app/shelf'

/** What a device keeps, without a browser. Like the real one it copies what goes in and out, and answers later. */
export function device(start: Kept[] = []) {
  const kept = new Map(start.map((one) => [one.id, structuredClone(one)]))
  const library = new Map<string, Mine>()
  const tableOf = (table: keyof Tables) => ({ kept, library })[table] as Map<string, { id: string }>
  const tabs: Array<{ listener: ((id: string | null) => void) | null; outdate(): void }> = []
  const state = { isRefusing: false }
  let before: number | null = null

  /** One more tab of the browser. A deaf one is not told what the others do. */
  async function tab({ isDeaf = false } = {}) {
    const self: (typeof tabs)[number] = { listener: null, outdate() {} }
    tabs.push(self)
    const answer = async <T>(work: () => T): Promise<T> => {
      await Promise.resolve()
      if (state.isRefusing) throw new Error('No storage')
      return structuredClone(work())
    }
    const database = {
      all: (table) => answer(() => [...tableOf(table).values()]),
      get: (table, id) => answer(() => tableOf(table).get(id)),
      put: (table, one) => answer(() => {
        const before = tableOf(table).get(one.id)
        tableOf(table).set(one.id, structuredClone(one))
        return before
      }),
      update: (table, id, change) => answer(() => {
        const now = change(structuredClone(tableOf(table).get(id)) as never)
        tableOf(table).set(id, structuredClone(now))
        return now
      }),
      delete: (table, id) => answer(() => void tableOf(table).delete(id)),
      tell: (id) => { for (const other of tabs) if (other !== self) other.listener?.(id) },
      hear: (listener) => { if (!isDeaf) self.listener = listener },
      onOutdated: (listener) => { self.outdate = listener },
    } as Database
    const place = placeOf(database)
    const shelf = createShelf(place, await readAll(place).catch(() => null), before)
    before = Date.now()
    return shelf
  }
  /** A newer app takes the storage over, and no tab of this one can use it any more. */
  function update() {
    state.isRefusing = true
    for (const tab of tabs) tab.outdate()
  }
  return { kept, library, state, tab, update }
}

/** Waits until everything that was started is written and told. */
export async function settled() {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve))
}
