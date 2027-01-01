import type { Id } from '../core/types'
import { ATTEMPTS, isRefused, Lost, pauseAfter, type Client } from './api'
import type { Connection } from './connection'
import type { Copies } from './copies'
import type { StoredFile, Upload } from './types'

/** The drawings and pictures of a project that is online. */
export interface Files {
  list(project: Id): Promise<StoredFile[]>
  /** Goes on by itself when the connection comes back. `progress` is told the share that arrived, from 0 to 1. */
  send(project: Id, file: File, options?: SendOptions): Promise<StoredFile>
  /** What was on its way when the app was closed, and that this device still has. Sent again under the same name, it goes on where it stopped. */
  stopped(project: Id): Promise<Array<{ id: Id; file: File }>>
  /** From this device when it has it, which also works without a connection. */
  read(project: Id, file: Pick<StoredFile, 'id'>): Promise<Blob>
  /** Only what this device has of it. */
  here(project: Id, file: Id): Promise<Blob | null>
  /** Something made from the files, such as the straight picture of a sheet. It is not sent, and leaves with the project. */
  keepHere(project: Id, name: Id, made: Blob): Promise<void>
  remove(project: Id, file: Id): Promise<void>
}

export interface SendOptions {
  /** The name that it has in the project. Otherwise it gets a new one. */
  id?: Id
  progress?(share: number): void
  signal?: AbortSignal
}

export function createFiles({ ask }: Client, copies: Pick<Copies, 'file' | 'keepFile' | 'forgetFile'>, connection: Connection): Files {
  const back = (signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
    if (!connection.state.get().isLost) return resolve()
    const settle = (done: () => void) => () => {
      off()
      signal?.removeEventListener('abort', given)
      done()
    }
    const off = connection.onBack(settle(resolve))
    const given = settle(() => reject(signal!.reason))
    signal?.addEventListener('abort', given)
  })

  /** Every piece that is missing, one after the other. The server says what it has, so nothing is sent twice. */
  async function sendPieces(project: Id, id: Id, name: string, bytes: Blob, { progress, signal }: SendOptions): Promise<StoredFile> {
    const order = signal ? { signal } : {}
    let upload: Upload | null = null
    /** At the piece that comes now. */
    let attempts = 0
    for (;;) {
      signal?.throwIfAborted()
      try {
        upload ??= await ask('POST /api/projects/:id/files', { at: { id: project }, body: { id, name, size: bytes.size }, ...order })
        progress?.(1 - upload.missing.length / Math.max(1, Math.ceil(bytes.size / upload.pieceSize)))
        const next: number | undefined = upload.missing[0]
        if (next === undefined) return upload.file
        const piece: Blob = bytes.slice(next * upload.pieceSize, (next + 1) * upload.pieceSize)
        upload = await ask('PUT /api/projects/:id/files/:file/pieces/:number', { at: { id: project, file: id, number: String(next) }, body: piece, ...order })
        attempts = 0
      } catch (error) {
        if (error instanceof Lost) connection.failed()
        else if (!isRefused(error, 'failed')) throw error
        else {
          await connection.check()
          if (!connection.state.get().isLost) {
            if (++attempts >= ATTEMPTS) throw error
            await pauseAfter(attempts)
          }
        }
        await back(signal)
        upload = null
      }
    }
  }

  async function here(project: Id, id: Id) {
    const kept = await copies.file(project, id).catch(() => undefined)
    return kept ? new Blob([kept.bytes], { type: kept.type }) : null
  }

  async function drop(project: Id, file: Id) {
    await copies.forgetFile(project, file).catch(() => undefined)
  }

  return {
    here,
    keepHere: async (project, name, made) => copies.keepFile(project, name, { bytes: await made.arrayBuffer(), type: made.type }),
    list: async (project) => (await ask('GET /api/projects/:id/files', { at: { id: project } })).files,
    async send(project, file, { id = crypto.randomUUID(), ...options } = {}) {
      // Kept first: it can then be finished even after the app was closed.
      await copies.keepFile(project, id, { bytes: await file.arrayBuffer(), type: file.type }).catch(() => undefined)
      try {
        return await sendPieces(project, id, file.name, file, options)
      } catch (error) {
        await drop(project, id)
        // Given up or refused: what arrived of it is of no use.
        void ask('DELETE /api/projects/:id/files/:file', { at: { id: project, file: id } }).catch(() => undefined)
        throw error
      }
    },
    async stopped(project) {
      const { files } = await ask('GET /api/projects/:id/files', { at: { id: project } })
      const all: Array<{ id: Id; file: File }> = []
      for (const { id, name, isComplete } of files) {
        const kept = isComplete ? null : await here(project, id)
        if (kept) all.push({ id, file: new File([kept], name, { type: kept.type }) })
      }
      return all
    },
    async read(project, { id }) {
      const kept = await here(project, id)
      if (kept) return kept
      const blob = await ask('GET /api/projects/:id/files/:file', { at: { id: project, file: id } })
      await copies.keepFile(project, id, { bytes: await blob.arrayBuffer(), type: blob.type }).catch(() => undefined)
      return blob
    },
    async remove(project, id) {
      await ask('DELETE /api/projects/:id/files/:file', { at: { id: project, file: id } }).catch((error: unknown) => { if (!isRefused(error, 'missing')) throw error })
      await drop(project, id)
    },
  }
}
