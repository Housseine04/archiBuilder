import type { Cabinet, Drawn } from './files'

const NAME = 'archibuilder-sheets'
const LISTS = ['files', 'unused'] as const
type List = (typeof LISTS)[number]

/** On this device, for every project that is on it alone. Nothing is opened before it is needed. */
export function openCabinet(): Cabinet {
  let opening: Promise<IDBDatabase> | null = null

  const open = () => (opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(NAME, 1)
    request.onupgradeneeded = () => { for (const list of LISTS) request.result.createObjectStore(list) }
    request.onsuccess = () => {
      // Safari can close it while the app is in the background: it is then opened again.
      request.result.onclose = () => { opening = null }
      resolve(request.result)
    }
    request.onerror = () => reject(request.error)
  }).catch((error: unknown) => {
    opening = null
    throw error
  }))

  async function run<T>(list: List, mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const transaction = (await open()).transaction(list, mode)
    const request = work(transaction.objectStore(list))
    return new Promise((resolve, reject) => {
      transaction.oncomplete = () => resolve(request.result)
      transaction.onerror = transaction.onabort = () => reject(new Error(transaction.error?.name === 'QuotaExceededError'
        ? "Il n'y a plus de place sur cet appareil pour garder cette feuille."
        : "Cette feuille n'a pas pu être gardée sur cet appareil."))
    })
  }

  return {
    async get(id) {
      const kept = await run<Drawn | undefined>('files', 'readonly', (store) => store.get(id))
      return kept ? new Blob([kept.bytes], { type: kept.type }) : null
    },
    // As bytes: Safari sometimes loses what is behind a file that it keeps.
    async put(id, file) {
      if (await run('files', 'readonly', (store) => store.getKey(id)) !== undefined) return
      const drawn: Drawn = { bytes: await file.arrayBuffer(), type: file.type }
      await run('files', 'readwrite', (store) => store.put(drawn, id))
    },
    async remove(id) {
      await run('files', 'readwrite', (store) => store.delete(id))
      await run('unused', 'readwrite', (store) => store.delete(id))
    },
    ids: async () => (await run('files', 'readonly', (store) => store.getAllKeys())).map(String),
    async unusedSince(id) { return await run<number | undefined>('unused', 'readonly', (store) => store.get(id)) ?? null },
    async noteUnused(id, since) {
      if (since === null) await run('unused', 'readwrite', (store) => store.delete(id))
      else await run('unused', 'readwrite', (store) => store.put(since, id))
    },
  }
}
