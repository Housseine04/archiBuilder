import type { Id } from '../../core/types'
import { isAway, isRefused } from '../../online/api'
import type { Online } from '../../online/online'
import type { ProjectCard } from '../../online/types'
import { contentOf } from '../desk'
import type { Kept } from '../keep'
import { PARTS } from '../part-list'
import { forgetSheets } from '../sheets/used'
import type { Shelf } from '../shelf'

/** The way online of the projects of this device. A project is in one place only, whatever stops on the way. */
export interface Bringer {
  /** Puts it online with everything that the parts keep beside it, then takes it off this device. Asked again, it goes on where it stopped. */
  bring(id: Id): Promise<Id>
  /** It was sent, and nobody knows whether it arrived. */
  noteSent(id: Id, as: Id): void
  /** Ends what had stopped on the way, once the list says what arrived. `open` is the project of this device that one works on. */
  settle(open: Id | undefined): Promise<void>
  /** Nothing of what went online stays on this device. */
  forget(): Promise<void>
}

const isThere = (cards: readonly ProjectCard[], id: Id) => cards.some((card) => card.id === id && !card.removed)

/** Online already, with files that are still to come: the one of this device only serves to send them. */
export const isLeaving = ({ sent, changed, removed }: Kept, cards: readonly ProjectCard[]): boolean =>
  removed === null && sent?.changed === changed && isThere(cards, sent.as)

export function createBringer(shelf: Shelf, online: Online, parts = PARTS): Bringer {
  const running = new Map<Id, Promise<Id>>()
  /** Refused since the app was opened, such as for lack of room. Only the architect asks again. */
  const refused = new Set<Id>()
  const now = (id: Id) => shelf.state.get().all.get(id)
  const isOnline = (id: Id) => isThere(online.state.get().cards, id)

  function note(id: Id, sent: Kept['sent']) {
    const kept = now(id)
    if (kept) shelf.amend(kept, (now) => ({ ...now, sent }))
  }

  /** Changed here since it was sent, this one is the good one. The other stays only if somebody worked on it. */
  async function callBack(id: Id, as: Id) {
    if (isOnline(as)) {
      const { version } = await online.client.ask('GET /api/projects/:id', { at: { id: as } })
      if (version === 1) await online.remove(as)
    }
    note(id, undefined)
  }

  async function send(id: Id): Promise<Id> {
    const kept = now(id)!
    const { changed } = kept
    if (kept.sent && kept.sent.changed !== changed) await callBack(id, kept.sent.as)
    const isInBin = online.state.get().cards.some((card) => card.id === kept.sent?.as && card.removed)
    const as = kept.sent?.changed === changed && !isInBin ? kept.sent.as : crypto.randomUUID()
    if (!isOnline(as)) {
      // Written down before it leaves: the page can be closed on the way.
      note(id, { as, changed })
      await shelf.settle().catch(() => undefined)
      try {
        await online.bring({ ...contentOf(kept), id: as }, kept.views)
      } catch (error) {
        if (!isAway(error)) note(id, undefined)
        throw error
      }
    }
    for (const { keeping } of parts) await keeping?.brought?.(id, as, online)
    const last = now(id)
    const removed = Date.now()
    // Changed in another tab in the meantime, it stays here as a project of its own.
    if (last) shelf.amend(last, (latest) => (latest.changed === changed ? { ...latest, removed } : { ...latest, sent: undefined }))
    return as
  }

  function bring(id: Id): Promise<Id> {
    const job = running.get(id) ?? send(id).finally(() => running.delete(id))
    running.set(id, job)
    return job
  }

  return {
    bring,
    noteSent(id, as) { note(id, { as, changed: now(id)!.changed }) },
    async settle(open) {
      for (const kept of [...shelf.state.get().all.values()]) {
        const { id, sent, removed } = kept
        if (!sent || removed !== null || running.has(id) || refused.has(id)) continue
        try {
          if (isLeaving(kept, online.state.get().cards) && id !== open) await bring(id)
          else await callBack(id, sent.as)
        } catch (error) {
          if (!isAway(error) && !isRefused(error, 'signed-out')) refused.add(id)
        }
      }
    },
    async forget() {
      const gone = [...shelf.state.get().all.values()].filter(({ sent, removed }) => sent && removed !== null)
      if (gone.length === 0) return
      for (const { id } of gone) shelf.erase(id)
      await forgetSheets(gone, shelf)
    },
  }
}
