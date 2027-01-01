import type { Id } from '../../core/types'
import { EXTRACT_TYPE } from '../../around/constants'
import { isRefused, reasonOf } from '../../online/api'
import type { Files } from '../../online/files'

/** Where the files of the surroundings of one project are kept. */
export interface Extracts {
  read(id: Id): Promise<Blob | undefined>
  /** Given up through the signal, when the connection does not come back. */
  keep(id: Id, file: Blob, signal?: AbortSignal): Promise<void>
  /** Forgets all of them but this one. */
  keepOnly(id: Id | null): Promise<void>
}

/** The few things asked of this device, so that the tests can do without its storage. A name is `<project>/<extract>`. */
export interface ExtractStore {
  get(name: string): Promise<ArrayBuffer | undefined>
  put(name: string, bytes: ArrayBuffer): Promise<void>
  delete(name: string): Promise<void>
  /** Those that begin like this. */
  names(start: string): Promise<string[]>
}

/** Beside a project that is on this device alone. */
export function deviceExtracts(store: ExtractStore, project: Id): Extracts {
  return {
    async read(id) {
      const bytes = await store.get(`${project}/${id}`)
      return bytes && new Blob([bytes], { type: EXTRACT_TYPE })
    },
    keep: async (id, file) => store.put(`${project}/${id}`, await file.arrayBuffer()),
    async keepOnly(id) {
      for (const name of await store.names(`${project}/`)) if (name !== `${project}/${id}`) await store.delete(name)
    },
  }
}

/** The name of the file says nothing of the place: it also goes to those who have a link. */
const NAME = 'alentours.gz'

export const onlineExtracts = (files: Files, project: Id): Extracts => ({
  read: (id) => files.read(project, { id }).catch((error: unknown) => {
    if (isRefused(error, 'missing')) return undefined
    throw new Error(reasonOf(error))
  }),
  async keep(id, file, signal) {
    await files.send(project, new File([file], NAME, { type: EXTRACT_TYPE }), { id, ...(signal && { signal }) }).catch((error: unknown) => { throw new Error(reasonOf(error)) })
  },
  // A named version or a step that is cancelled can bring any of them back, even months later.
  keepOnly: async () => undefined,
})
