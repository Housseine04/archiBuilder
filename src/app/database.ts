import type { Id } from '../core/types'
import { migrated, type Database, type FirstKept, type Tables } from './keep'

const NAME = 'archibuilder'
/** Goes up with another table only: an older app then reads nothing at all, while it still says which projects are too new for it. */
const LAYOUT = 2
const TABLES = ['kept', 'library'] satisfies Array<keyof Tables>
/** Where version 1 kept the changes made to the examples. */
const FIRST = 'projects'

/** All of it is done, or nothing. */
function upgrade({ result: database, transaction }: IDBOpenDBRequest) {
  for (const table of TABLES) if (!database.objectStoreNames.contains(table)) database.createObjectStore(table, { keyPath: 'id' })
  if (!database.objectStoreNames.contains(FIRST)) return
  const reading: IDBRequest<FirstKept[]> = transaction!.objectStore(FIRST).getAll()
  reading.onsuccess = () => {
    for (const one of reading.result) transaction!.objectStore('kept').put(migrated(one))
    database.deleteObjectStore(FIRST)
  }
}

/** The storage of this device. It throws when the browser refuses it, as in some private windows. */
export function openDatabase(onBlocked: () => void): Database {
  let opening: Promise<IDBDatabase> | null = null
  let isAsked = false
  let tellOutdated = () => {}
  const tabs = new BroadcastChannel(NAME)

  const open = () => (opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(NAME, LAYOUT)
    request.onupgradeneeded = () => upgrade(request)
    request.onsuccess = () => {
      const { result: database } = request
      // Safari can close it while the app is in the background: it is then opened again.
      database.onclose = () => { opening = null }
      // A newer app is waiting for it, unless it is being erased. From then on, this one can no longer open it.
      database.onversionchange = ({ newVersion }) => {
        database.close()
        opening = null
        if (newVersion !== null) tellOutdated()
      }
      resolve(database)
    }
    request.onerror = () => reject(request.error)
    // An older app, open in another tab, does not let go. This goes on as soon as that tab is closed.
    request.onblocked = onBlocked
  }).catch((error: unknown) => {
    opening = null
    throw error
  }))

  async function run<T>(table: keyof Tables, mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const database = await open()
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(table, mode)
      const request = work(transaction.objectStore(table))
      // Without waiting for the answer: the page may be closed right after the change.
      transaction.commit()
      transaction.oncomplete = () => resolve(request.result)
      transaction.onerror = transaction.onabort = () => reject(transaction.error)
    })
  }

  /** Asks the system not to erase it when space runs out. It decides by itself. */
  function persist() {
    if (isAsked) return
    isAsked = true
    void navigator.storage?.persist?.().catch(() => undefined)
  }

  return {
    all: (table) => run(table, 'readonly', (store) => store.getAll()),
    get: (table, id) => run(table, 'readonly', (store) => store.get(id)),
    put(table, entry) {
      if (!('project' in entry) || entry.project) persist()
      return run(table, 'readwrite', (store) => {
        const reading = store.get(entry.id)
        store.put(entry)
        return reading
      })
    },
    async update<T extends keyof Tables>(table: T, id: Id, change: (now: Tables[T] | undefined) => Tables[T]) {
      const database = await open()
      return new Promise<Tables[T]>((resolve, reject) => {
        const transaction = database.transaction(table, 'readwrite')
        const store = transaction.objectStore(table)
        const reading: IDBRequest<Tables[T] | undefined> = store.get(id)
        let now: Tables[T]
        reading.onsuccess = () => {
          now = change(reading.result)
          store.put(now)
          transaction.commit()
        }
        transaction.oncomplete = () => resolve(now)
        transaction.onerror = transaction.onabort = () => reject(transaction.error)
      })
    },
    delete: (table, id) => run(table, 'readwrite', (store) => store.delete(id)),
    tell: (id) => tabs.postMessage(id),
    hear(listener) {
      tabs.addEventListener('message', ({ data }: MessageEvent<Id>) => listener(data))
      // A tab that slept in the background may have missed a message.
      document.addEventListener('visibilitychange', () => { if (!document.hidden) listener(null) })
    },
    onOutdated(listener) { tellOutdated = listener },
  }
}
