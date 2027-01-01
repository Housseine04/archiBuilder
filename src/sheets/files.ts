import type { Id, Project, Sheet } from '../core/types'
import type { SheetFiles, Source } from './types'

/** Named files on this device, and since when nothing needs them. */
export interface Cabinet {
  get(id: Id): Promise<Blob | null>
  /** What is there under this name stays: it is the same. */
  put(id: Id, file: Blob): Promise<void>
  remove(id: Id): Promise<void>
  ids(): Promise<Id[]>
  unusedSince(id: Id): Promise<number | null>
  noteUnused(id: Id, since: number | null): Promise<void>
}

/** The content of a file, as it is kept. */
export interface Drawn {
  bytes: ArrayBuffer
  type: string
}

/** The name of a file, made of its content. It looks like those of crypto.randomUUID(), which the server expects. */
export async function idOf(content: Blob | string): Promise<Id> {
  const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : await content.arrayBuffer()
  const print = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  return [print.slice(0, 8), print.slice(8, 12), print.slice(12, 16), print.slice(16, 20), print.slice(20, 32)].join('-')
}

/** The straight picture of a sheet, or the small one for lists. Other corners make another picture, which has another name. */
export const pictureId = (file: Id, { page, corners, evened }: Source, kind: 'straight' | 'small'): Promise<Id> =>
  idOf(JSON.stringify([file, page ?? null, corners, evened, kind]))

/** Of a project that is on this device alone. */
export const deviceFiles = (cabinet: Cabinet): SheetFiles => ({ get: cabinet.get, put: cabinet.put, keep: cabinet.put })

/** Every file that the sheets of a project need. */
export const filesOf = async (sheets: Project['sheets']): Promise<Id[]> =>
  (await Promise.all(Object.values(sheets).map(async ({ file, source }: Sheet) =>
    (file ? [file.id, ...(source ? await Promise.all([pictureId(file.id, source, 'straight'), pictureId(file.id, source, 'small')]) : [])] : [])))).flat()

/** How long a file stays after the last sheet that needed it, in milliseconds: « Annuler » or a deleted project can bring the sheet back. */
export const UNUSED_KEPT = 30 * 24 * 60 * 60 * 1000

/** Removes what no project of this device has needed for a while. */
export async function sweep(cabinet: Cabinet, used: ReadonlySet<Id>, now: number): Promise<void> {
  for (const id of await cabinet.ids()) {
    const since = await cabinet.unusedSince(id)
    if (used.has(id)) {
      if (since !== null) await cabinet.noteUnused(id, null)
    } else if (since === null) await cabinet.noteUnused(id, now)
    else if (now - since > UNUSED_KEPT) await cabinet.remove(id)
  }
}
