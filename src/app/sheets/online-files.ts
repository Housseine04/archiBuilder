import { isRefused, Lost, reasonOf, Refused } from '../../online/api'
import type { Files } from '../../online/files'
import type { StoredFile } from '../../online/types'
import type { Id, Project } from '../../core/types'
import { filesOf, pictureId, type Cabinet } from '../../sheets/files'
import type { Sending, SheetFiles } from '../../sheets/types'
import { createStore, type Store } from '../store'

export interface SendingState {
  /** How much of it arrived, from 0 to 1. Null when nothing is on its way. */
  share: number | null
  /** Why something is still on this device only, in French. */
  refusal: string | null
}

/** The files of a project that is online, with what was opened kept on this device. */
export interface OnlineFiles extends SheetFiles {
  state: Store<SendingState>
  /** Sends what these sheets need and that the server does not have, when this device has it: a project that came from here, or from a file. */
  send(sheets: Project['sheets'], progress?: (share: number) => void): Promise<void>
  /** The same while the architect works: `state` says how it goes. */
  complete(sheets: Project['sheets']): Promise<void>
  /** Files that no sheet shows any more. They stay until the architect decides: an older state of the project may need them. */
  unused(sheets: Project['sheets']): Promise<StoredFile[]>
  /** Originals whose sending stopped when the page was closed, before their sheets were added. */
  interrupted(sheets: Project['sheets']): Promise<Array<{ id: Id; file: File }>>
  remove(files: ReadonlyArray<Pick<StoredFile, 'id'>>): Promise<void>
}

/** A file that came less than this ago may be waiting for its sheet, which another device is adding. In milliseconds. */
const FRESH = 24 * 60 * 60 * 1000
/** How the pictures that the app made are called on the server, after the name of their sheet. */
const MADE = { small: ' (vignette).jpg', straight: ' (redressée).jpg' }
export const isOriginal = ({ name }: Pick<StoredFile, 'name'>) => !Object.values(MADE).some((end) => name.endsWith(end))
/** Only Safari opens them: the other browsers show the picture that it made. */
const isForSafari = (type: string | null) => type === 'image/heic'

export function onlineFiles(files: Files, project: Id, cabinet: Pick<Cabinet, 'get'>, now: () => number = Date.now): OnlineFiles {
  const state = createStore<SendingState>({ share: null, refusal: null })
  /** What the server has whole, with its type. Null until it is known. */
  let there: Promise<Map<Id, string | null>> | null = null
  let completing: Promise<void> | null = null
  let next: Project['sheets'] | null = null

  const readThere = () => (there ??= files.list(project).then((all) => new Map(all.filter(({ isComplete }) => isComplete).map(({ id, type }) => [id, type]))).catch((error: unknown) => {
    there = null
    throw error
  }))

  const here = async (id: Id) => await files.here(project, id) ?? await cabinet.get(id).catch(() => null)

  async function put(id: Id, file: File, sending: Sending = {}) {
    const known = await readThere()
    sending.signal?.throwIfAborted()
    // Sent again and given up, it would be taken away from the sheets that have it.
    if (known.has(id)) return
    const { type } = await files.send(project, file, { ...sending, id })
    known.set(id, type)
  }

  async function send(sheets: Project['sheets'], progress: (share: number) => void = () => undefined) {
    const known = await readThere()
    const all = Object.values(sheets)
    const sendFrom = async (id: Id, name: string, at: number) => {
      const bytes = known.has(id) ? null : await here(id)
      if (bytes) await put(id, new File([bytes], name, { type: bytes.type }), { progress: (share) => progress((at + share) / all.length) })
    }
    let refused: Refused | null = null
    for (const [at, { name, file, source }] of all.entries()) {
      if (!file || !source) continue
      try {
        await sendFrom(file.id, file.name, at)
        await sendFrom(await pictureId(file.id, source, 'small'), `${name}${MADE.small}`, at)
        if (isForSafari(known.get(file.id) ?? null)) await sendFrom(await pictureId(file.id, source, 'straight'), `${name}${MADE.straight}`, at)
      } catch (error) {
        if (!(error instanceof Refused)) throw error
        // One that is too heavy does not hold back the others.
        refused ??= new Refused({ ...error.problem, text: `« ${file.name} » : ${error.problem.text}` })
      }
    }
    if (refused) throw refused
  }

  async function completeAll() {
    state.set({ refusal: null })
    try {
      for (let sheets = next; sheets; sheets = next) {
        next = null
        await send(sheets, (share) => state.set({ share }))
      }
    } catch (error) {
      // It goes on when the connection is back.
      if (!(error instanceof Lost)) state.set({ refusal: reasonOf(error) })
    } finally {
      completing = null
      state.set({ share: null })
    }
  }

  return {
    state, send,
    async get(id) {
      const kept = await here(id)
      if (kept) return kept
      try {
        return await files.read(project, { id })
      } catch (error) {
        if (isRefused(error, 'missing')) return null
        throw new Error(reasonOf(error), { cause: error })
      }
    },
    async put(id, file, sending) {
      try {
        await put(id, file, sending)
      } catch (error) {
        if (sending?.signal?.aborted) throw error
        throw new Error(reasonOf(error), { cause: error })
      }
    },
    keep: (id, made) => files.keepHere(project, id, made),
    complete(sheets) {
      next = sheets
      return (completing ??= completeAll())
    },
    async unused(sheets) {
      const used = new Set(await filesOf(sheets))
      return (await files.list(project)).filter(({ id, type, at, isComplete }) => isComplete && !used.has(id) && type !== null && /^image\/|pdf$/.test(type) && now() - at > FRESH)
    },
    async interrupted(sheets) {
      const used = new Set(await filesOf(sheets))
      return (await files.stopped(project)).filter(({ id, file }) => !used.has(id) && isOriginal(file) && /^image\/|pdf$/.test(file.type))
    },
    async remove(gone) {
      for (const { id } of gone) {
        await files.remove(project, id)
        ;(await readThere()).delete(id)
      }
    },
  }
}
