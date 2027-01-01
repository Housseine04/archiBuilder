import type { Id, Project } from '../core/types'
import { filesOf, idOf, pictureId, type Cabinet } from './files'

/** The pictures that a project takes along in its own file. */

/** What the file of a project says of each picture that follows it, in the same order. */
export interface Packed {
  id: Id
  size: number
  type: string
}

export interface Pack {
  files: Array<{ id: Id; file: Blob }>
  /** Sheets whose picture stays behind. */
  missing: Array<{ name: string; why: 'heavy' | 'absent' }>
}

/** The most that the pictures of one file weigh together, in bytes. A tablet has to hold and share it. */
export const MOST = 200 * 1024 * 1024
/** Other browsers than Safari only show what it made of these. */
const isForSafari = (file: Blob) => file.type === 'image/heic' || file.type === 'image/heif'

export const hasPictures = (sheets: Project['sheets']) => Object.values(sheets).some(({ file }) => file)

/** The originals, as long as there is room, and the small pictures for the list. The straight ones are made again from the originals. */
export async function pack(sheets: Project['sheets'], get: (id: Id) => Promise<Blob | null>, most = MOST): Promise<Pack> {
  const files = new Map<Id, Blob>()
  const missing: Pack['missing'] = []
  let room = most
  const read = async (id: Id) => files.get(id) ?? await get(id).catch(() => null)
  for (const { name, file, source } of Object.values(sheets)) {
    if (!file || !source) continue
    const original = await read(file.id)
    if (!original) {
      missing.push({ name, why: 'absent' })
      continue
    }
    const needed = new Map([[file.id, original]])
    for (const kind of isForSafari(original) ? ['small', 'straight'] as const : ['small'] as const) {
      const id = await pictureId(file.id, source, kind)
      const made = await read(id)
      if (made) needed.set(id, made)
    }
    const added = [...needed].filter(([id]) => !files.has(id))
    const weight = added.reduce((sum, [, { size }]) => sum + size, 0)
    if (weight > room) missing.push({ name, why: 'heavy' })
    else {
      room -= weight
      for (const [id, one] of added) files.set(id, one)
    }
  }
  return { files: [...files].map(([id, file]) => ({ id, file })), missing }
}

/** Puts the pictures of a file on this device. What is not what it says it is, or belongs to no sheet of the project, is left out. */
export async function unpack(sheets: Project['sheets'], packed: readonly Packed[], bytes: Blob, cabinet: Pick<Cabinet, 'put'>): Promise<void> {
  const originals = new Set(Object.values(sheets).flatMap(({ file }) => file?.id ?? []))
  const made = new Set((await filesOf(sheets)).filter((id) => !originals.has(id)))
  let at = 0
  for (const { id, size, type } of packed) {
    const file = bytes.slice(at, at += size, type)
    if (file.size !== size) return
    if (made.has(id) || (originals.has(id) && await idOf(file) === id)) await cabinet.put(id, file)
  }
}
