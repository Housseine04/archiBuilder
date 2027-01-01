import type { Id } from '../../core/types'
import { openCabinet } from '../../sheets/cabinet'
import { filesOf } from '../../sheets/files'
import type { Kept } from '../keep'
import { troubleOf } from '../projects/trouble'
import type { Shelf } from '../shelf'

/** What the projects of this device need, also those that were deleted and can be taken back. Null when one of them is not understood here. */
export async function usedHere(shelf: Shelf): Promise<Set<Id> | null> {
  const all = [...shelf.state.get().all.values()]
  if (!shelf.isRead || all.some((kept) => troubleOf(kept) !== null)) return null
  return new Set((await Promise.all(all.map(({ project }) => filesOf(project?.sheets ?? {})))).flat())
}

/** The pictures of projects that left this device for good, except those that another one needs. */
export async function forgetSheets(gone: readonly Kept[], shelf: Shelf, cabinet = openCabinet()): Promise<void> {
  const used = await usedHere(shelf)
  if (!used) return
  for (const { project } of gone) for (const id of await filesOf(project?.sheets ?? {})) if (!used.has(id)) await cabinet.remove(id)
}
