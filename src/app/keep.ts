import type { Project } from '../core/types'
import type { Display, SavedCamera } from '../view/types'
import type { ExampleId } from './examples'

/** A view saved by the architect: where one looks from, and what is displayed. */
export interface SavedView {
  id: string
  name: string
  camera: SavedCamera
  display: Omit<Display, 'selected'>
}

/** What stays on the device for one project. */
export interface Kept {
  example: ExampleId
  /** Null while the example was not changed. */
  project: Project | null
  views: SavedView[]
  /** Time of the last use, so that the app opens the same project again. */
  at: number
}

export interface Keeper {
  /** The last one used comes first. */
  all(): Promise<Kept[]>
  /** Gives back what was there before, which another tab may have written. */
  write(kept: Kept): Promise<Kept | undefined>
  clear(): Promise<void>
  /** Another tab may have written something since the last call of `all`. */
  onChange(listener: () => void): void
}

const [DATABASE, STORE] = ['archibuilder', 'projects']

/** The storage of this device. It throws when the browser refuses it, as in some private windows. */
export function createKeeper(): Keeper {
  let opening: Promise<IDBDatabase> | null = null
  let isAsked = false
  const tabs = new BroadcastChannel(DATABASE)

  const open = () => (opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'example' })
    request.onsuccess = () => {
      // Safari can close it while the app is in the background: it is then opened again.
      request.result.onclose = () => { opening = null }
      resolve(request.result)
    }
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('Storage is blocked'))
  }).catch((error: unknown) => {
    opening = null
    throw error
  }))

  async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const database = await open()
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE, mode)
      const request = work(transaction.objectStore(STORE))
      // Without waiting for the answer: the page may be closed right after the change.
      transaction.commit()
      transaction.oncomplete = () => resolve(request.result)
      transaction.onerror = transaction.onabort = () => reject(transaction.error)
    })
  }

  return {
    all: async () => (await run<Kept[]>('readonly', (store) => store.getAll())).sort((a, b) => b.at - a.at),
    async write(kept) {
      const before = await run<Kept | undefined>('readwrite', (store) => {
        const reading = store.get(kept.example)
        store.put(kept)
        return reading
      })
      tabs.postMessage(null)
      // Asks the system not to erase it when space runs out. It decides by itself.
      if (kept.project && !isAsked) {
        isAsked = true
        void navigator.storage?.persist?.().catch(() => undefined)
      }
      return before
    },
    clear: () => run('readwrite', (store) => store.clear()),
    onChange(listener) {
      tabs.addEventListener('message', listener)
      // A tab that slept in the background may have missed a message.
      document.addEventListener('visibilitychange', () => { if (!document.hidden) listener() })
    },
  }
}
