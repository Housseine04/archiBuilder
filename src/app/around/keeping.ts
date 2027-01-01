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
