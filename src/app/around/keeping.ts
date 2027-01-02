import type { Id, Project } from '../../core/types'
import type { Online } from '../../online/online'
import { extractStore } from './extract-store'
import { deviceExtracts, onlineExtracts, type ExtractStore } from './extracts'
import type { PartKeeping } from '../part'

/** The files of the surroundings go with their project. */
export function keepingOf(store: ExtractStore): Required<PartKeeping> {
  const idsOf = async (project: string) => (await store.names(`${project}/`)).map((name) => name.slice(project.length + 1))
  return {
    async copied(from, to) {
      for (const id of await idsOf(from)) await store.put(`${to}/${id}`, (await store.get(`${from}/${id}`))!)
    },
    async brought(from, to, { files }) {
      const [here, there] = [deviceExtracts(store, from), onlineExtracts(files, to)]
      for (const id of await idsOf(from)) await there.keep(id, (await here.read(id))!)
    },
    erased: (project) => deviceExtracts(store, project).keepOnly(null),
  }
}

export const keeping = keepingOf(extractStore)

/** How long a project that was opened from a file waits for its maps to be online before it shows, in milliseconds. They go on after that. */
const WAIT = 8000

/**
 * The maps that came in the file of a project go where the project `to` now is. Online, this device has them at once and keeps them if they
 * could not leave. Without room for them the project still opens, and says that its place has to be chosen again.
 */
export async function keepMaps(to: Id, { settings: { around } }: Project, maps: Blob | undefined, online: Online | null, store = extractStore, wait = WAIT): Promise<void> {
  if (!maps || !around) return
  if (!online) return deviceExtracts(store, to).keep(around.extract, maps).catch(() => undefined)
  const sent = onlineExtracts(online.files, to).keep(around.extract, maps).catch(() => online.files.keepHere(to, around.extract, maps).catch(() => undefined))
  await Promise.race([sent, new Promise((resolve) => setTimeout(resolve, wait))])
}
