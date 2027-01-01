import type { Id } from '../../core/types'
import type { SheetState } from '../../reading/exchange'
import type { ReadingShelf } from './home'
import { refused } from './refused'

const NAME = 'archibuilder-readings'
const LIST = 'projects'

/** Opened for one thing at a time, so that nothing stays open while the app sleeps. */
const run = <T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>) => new Promise<T>((resolve, reject) => {
  const failed = () => reject(refused("La lecture n'a pas pu être gardée sur cet appareil."))
  const opening = indexedDB.open(NAME, 1)
  opening.onupgradeneeded = () => { opening.result.createObjectStore(LIST) }
  opening.onerror = failed
  opening.onsuccess = () => {
    const transaction = opening.result.transaction(LIST, mode)
    const request = work(transaction.objectStore(LIST))
    transaction.oncomplete = () => resolve(request.result)
    transaction.onerror = transaction.onabort = failed
    opening.result.close()
  }
})

/** The readings of a project that is only on this device, beside its sheets. */
export const readingShelf = (project: Id): ReadingShelf => ({
  read: async () => ((await run('readonly', (store) => store.get(project))) as SheetState[] | undefined) ?? [],
  async write(states) { await run('readwrite', (store) => store.put(states, project)) },
})

export async function eraseReadings(project: Id): Promise<void> {
  await run('readwrite', (store) => store.delete(project))
}
