import type { Cabinet, List } from './files'

const NAME = 'archibuilder-sheets'
const LISTS: readonly List[] = ['originals', 'sheets']

/** On this device. Nothing is opened before it is needed. */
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
    get: (list, name) => run(list, 'readonly', (store) => store.get(name)),
    put: (list, name, thing) => run(list, 'readwrite', (store) => store.put(thing, name)).then(() => undefined),
    delete: (list, name) => run(list, 'readwrite', (store) => store.delete(name)),
    names: (list, start) => run(list, 'readonly', (store) => store.getAllKeys(IDBKeyRange.bound(start, `${start}\uffff`))) as Promise<string[]>,
  }
}
