import type { Id } from '../core/types'
import type { SheetFile, SheetFiles } from './types'

/** A place for named things, in two lists: the originals, and what was made from them for each sheet. */
export interface Cabinet {
  get<T>(list: List, name: string): Promise<T | undefined>
  put(list: List, name: string, thing: unknown): Promise<void>
  delete(list: List, name: string): Promise<void>
  /** The names that begin like this. */
  names(list: List, start: string): Promise<string[]>
}

export type List = 'originals' | 'sheets'

/** One entry of « sheets »: everything but the original, which several sheets may share. */
interface Made extends Omit<SheetFile, 'original'> {
  original: string
}

const sheetName = (project: Id, sheet: Id) => `${project}/${sheet}`

/** The same file is kept once: each page of a PDF is a sheet of its own. */
export function createFiles(cabinet: Cabinet): SheetFiles {
  /** One after the other: an original must not disappear while a sheet that needs it is being written. */
  let last: Promise<unknown> = Promise.resolve()
  const next = <T>(work: () => Promise<T>): Promise<T> => {
    const done = last.then(work)
    last = done.catch(() => undefined)
    return done
  }

  async function dropUnused(project: Id, original: string) {
    for (const name of await cabinet.names('sheets', `${project}/`)) {
      if ((await cabinet.get<Made>('sheets', name))?.original === original) return
    }
    await cabinet.delete('originals', original)
  }

  return {
    put: (project, sheet, { original, ...made }) => next(async () => {
      const name = `${project}/${await printOf(original)}`
      const before = await cabinet.get<Made>('sheets', sheetName(project, sheet))
      if (!(await cabinet.names('originals', name)).length) await cabinet.put('originals', name, original)
      await cabinet.put('sheets', sheetName(project, sheet), { ...made, original: name } satisfies Made)
      if (before && before.original !== name) await dropUnused(project, before.original)
    }),
    get: (project, sheet) => next(async () => {
      const made = await cabinet.get<Made>('sheets', sheetName(project, sheet))
      const original = made && await cabinet.get<Blob>('originals', made.original)
      return original ? { ...made, original } : null
    }),
    remove: (project, sheet) => next(async () => {
      const made = await cabinet.get<Made>('sheets', sheetName(project, sheet))
      await cabinet.delete('sheets', sheetName(project, sheet))
      if (made) await dropUnused(project, made.original)
    }),
    list: (project) => next(async () => (await cabinet.names('sheets', `${project}/`)).map((name) => name.slice(project.length + 1))),
  }
}

async function printOf(file: Blob): Promise<string> {
  const print = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  return [...new Uint8Array(print)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * Removes the files of the sheets that are no longer in the project. Call it when a project is opened, never right after a removal:
 * taking the removal back needs them.
 */
export async function tidy(files: SheetFiles, project: Id, kept: readonly Id[]): Promise<void> {
  for (const sheet of await files.list(project)) if (!kept.includes(sheet)) await files.remove(project, sheet)
}

/** A copy of a project has its own files. */
export async function copyFiles(files: SheetFiles, from: Id, to: Id): Promise<void> {
  for (const sheet of await files.list(from)) {
    const file = await files.get(from, sheet)
    if (file) await files.put(to, sheet, file)
  }
}
