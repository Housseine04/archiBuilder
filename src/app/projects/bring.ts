import type { Id } from '../../core/types'
import type { Online } from '../../online/online'
import { contentOf } from '../desk'
import type { Kept } from '../keep'
import { PARTS } from '../part-list'

/** Puts a project of this device online, with everything that the parts keep beside it. Gives the identifier that it has there. */
export function createBringer(online: Online, parts = PARTS) {
  /** Projects that arrived without all of their files: the next attempt sends only the files. */
  const arrived = new Map<string, Id>()
  return async (kept: Kept): Promise<Id> => {
    const state = `${kept.id} ${kept.revision}`
    const id = arrived.get(state) ?? await online.bring(contentOf(kept), kept.views)
    arrived.set(state, id)
    for (const { keeping } of parts) await keeping?.brought?.(kept.id, id, online)
    arrived.delete(state)
    return id
  }
}
