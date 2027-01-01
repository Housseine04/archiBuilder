import type { ExtractStore } from './extracts'

const NAME = 'archibuilder-around'
const LIST = 'extracts'

/** Opened for one thing at a time, so that nothing stays open while the app sleeps. */
const run = <T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>) => new Promise<T>((resolve, reject) => {
  const failed = (request: IDBRequest | IDBTransaction) => () => reject(new Error(request.error?.name === 'QuotaExceededError'
    ? "Il n'y a plus de place sur cet appareil pour garder les alentours."
    : "Les alentours n'ont pas pu être gardés sur cet appareil."))
  const opening = indexedDB.open(NAME, 1)
  opening.onupgradeneeded = () => { opening.result.createObjectStore(LIST) }
  opening.onerror = failed(opening)
  opening.onsuccess = () => {
    const transaction = opening.result.transaction(LIST, mode)
    const request = work(transaction.objectStore(LIST))
    transaction.oncomplete = () => resolve(request.result)
    transaction.onerror = transaction.onabort = failed(transaction)
    opening.result.close()
  }
})

export const extractStore: ExtractStore = {
  get: (name) => run('readonly', (store) => store.get(name)),
  async put(name, bytes) { await run('readwrite', (store) => store.put(bytes, name)) },
  delete: (name) => run('readwrite', (store) => store.delete(name)),
  names: async (start) => (await run('readonly', (store) => store.getAllKeys(IDBKeyRange.bound(start, `${start}\uffff`)))).map(String),
}
