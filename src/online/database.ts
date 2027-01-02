import type { Id } from '../core/types'
import type { Copies, KeptFile, LibraryDue, Waiting } from './copies'
import type { Me, Opened, ProjectCard } from './types'

const [NAME, VERSION] = ['archibuilder-online', 1]
const STORES = ['facts', 'projects', 'files', 'waiting'] as const
type StoreName = (typeof STORES)[number]

/** Beside the projects that belong to this device alone: see src/app/database.ts. */
export function openCopies(): Copies {
  let opening: Promise<IDBDatabase> | null = null

  const open = () => (opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(NAME, VERSION)
    request.onupgradeneeded = () => {
      for (const name of STORES) request.result.createObjectStore(name)
      request.transaction!.objectStore('waiting').createIndex('project', 'project')
    }
    request.onsuccess = () => {
      const { result: database } = request
      // Safari can close it while the app is in the background: it is then opened again.
      database.onclose = () => { opening = null }
      database.onversionchange = () => {
        database.close()
        opening = null
      }
      resolve(database)
    }
    request.onerror = () => reject(request.error)
  }).catch((error: unknown) => {
    opening = null
    throw error
  }))

  async function run<T>(name: StoreName, mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
    const database = await open()
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(name, mode)
      const request = work(transaction.objectStore(name))
      transaction.oncomplete = () => resolve(request?.result as T)
      transaction.onerror = transaction.onabort = () => reject(transaction.error)
    })
  }

  const read = <T>(name: StoreName, key: string) => run<T | undefined>(name, 'readonly', (store) => store.get(key))
  const put = (name: StoreName, key: string, value: unknown) => run<void>(name, 'readwrite', (store) => { store.put(value, key) })
  const remove = (name: StoreName, key: string | IDBKeyRange) => run<void>(name, 'readwrite', (store) => { store.delete(key) })
  let isAsked = false
  /** Asks the system not to erase the copies when space runs out. It decides by itself. */
  function askToLast() {
    if (isAsked) return
    isAsked = true
    void navigator.storage?.persist?.().catch(() => undefined)
  }
  const fileKey = (project: Id, id: Id) => `${project}/${id}`

  return {
    me: async () => await read<Me>('facts', 'me') ?? null,
    keepMe: (me) => put('facts', 'me', me),
    cards: async () => await read<ProjectCard[]>('facts', 'cards') ?? [],
    keepCards: (cards) => put('facts', 'cards', cards),
    ids: () => run<IDBValidKey[]>('projects', 'readonly', (store) => store.getAllKeys()).then((keys) => keys.map(String)),
    project: (id) => read<Opened>('projects', id),
    keepProject: (id, opened) => run<void>('projects', 'readwrite', (store) => {
      askToLast()
      const reading: IDBRequest<Opened | undefined> = store.get(id)
      reading.onsuccess = () => { if ((reading.result?.version ?? -1) <= opened.version) store.put(opened, id) }
    }),
    async forgetProject(id) {
      await remove('projects', id)
      await remove('files', IDBKeyRange.bound(fileKey(id, ''), fileKey(id, '\uffff')))
    },
    waiting: async (project) => (await run<Waiting[]>('waiting', 'readonly', (store) => store.index('project').getAll(project))).sort((a, b) => a.order - b.order),
    keepWaiting: (waiting) => put('waiting', waiting.id, waiting),
    forgetWaiting: (id) => remove('waiting', id),
    file: (project, id) => read<KeptFile>('files', fileKey(project, id)),
    keepFile: (project, id, file) => put('files', fileKey(project, id), file),
    forgetFile: (project, id) => remove('files', fileKey(project, id)),
    async noteLibrary(change) {
      let next: LibraryDue = { isKnown: false, due: {} }
      await run<void>('facts', 'readwrite', (store) => {
        const reading: IDBRequest<LibraryDue | undefined> = store.get('library')
        reading.onsuccess = () => { store.put(next = change(reading.result ?? next), 'library') }
      })
      return next
    },
    async clear() {
      for (const name of STORES) await run<void>(name, 'readwrite', (store) => { store.clear() })
    },
  }
}
