import { apply } from '../../core'
import type { Id, Project } from '../../core/types'
import { openCabinet } from '../../sheets/cabinet'
import { unpack } from '../../sheets/packing'
import { blank, contentOf, type Desk } from '../desk'
import { EXAMPLES } from '../examples'
import { deliver } from '../export/deliver'
import type { Kept, SavedView } from '../keep'
import { PARTS } from '../part-list'
import type { Shelf } from '../shelf'
import { copyOf, mapsIn, parted, readCopy, type Copy, type Opened } from './file'
import { unzipped } from './zip'

/** Changes since the last copy that are worth a reminder. A copy in a file is the only one outside of this device. */
const MANY = 50
/** A project of a large building weighs less than a tenth of this without the pictures of its sheets, in bytes. */
const LARGEST = 100 * 1024 * 1024

export const needsCopy = ({ example, uncopied }: Pick<Kept, 'example' | 'uncopied'>) => example === null && uncopied >= MANY
export const uncopiedText = ({ uncopied, copied }: Pick<Kept, 'uncopied' | 'copied'>) => (copied === 0 ? `Jamais copié, ${uncopied} changements` : `${uncopied} changements depuis la dernière copie`)

/** The name of a project, even of one that cannot be opened. */
export function nameOf({ example, project }: Pick<Kept, 'example' | 'project'>): string {
  if (example) return EXAMPLES[example].name
  const name: unknown = project?.name
  return typeof name === 'string' && name.trim() ? name : 'Projet sans nom'
}

/** Puts a new project on the device and gives what it is kept under. `copied` is for one that comes from a file. */
export function add(shelf: Shelf, project: Project, views: SavedView[] = [], copied = 0): Id {
  const id = crypto.randomUUID()
  shelf.put({ ...blank(id, null, { ...project, id }), views, changed: Date.now(), copied })
  return id
}

export const duplicate = (shelf: Shelf, kept: Kept): Id => {
  const project = contentOf(kept)
  const id = add(shelf, { ...project, name: `${project.name} (copie)` }, kept.views)
  for (const { keeping } of PARTS) void keeping?.copied?.(kept.id, id).catch(() => undefined)
  return id
}

/** Gives the reason in French when the name is refused, or null. */
export function rename(shelf: Shelf, desk: Desk | null, kept: Kept, name: string): string | null {
  const commands = [{ do: 'rename', name: name.trim() } as const]
  if (desk?.state.get().id === kept.id) return desk.run('Nom du projet', commands)
  const result = apply(contentOf(kept), commands, 'architect')
  if (!result.ok) return result.reason
  const at = Date.now()
  shelf.amend(kept, (now) => {
    const renamed = apply(contentOf(now), commands, 'architect')
    return renamed.ok ? { ...now, project: renamed.project, changed: at, uncopied: now.uncopied + 1 } : now
  })
  return null
}

export function remove(shelf: Shelf, kept: Kept): void {
  const removed = Date.now()
  shelf.amend(kept, (now) => ({ ...now, removed }))
}

export const takeBack = (shelf: Shelf, kept: Kept): void => shelf.amend(kept, (now) => ({ ...now, removed: null, sent: undefined }))

/** What a file is made of, and the name that it gets. */
export type Named = Copy & { name: string }
export const copiesOf = (all: readonly Kept[]): Named[] => all.map((kept) => ({ name: nameOf(kept), project: contentOf(kept), views: kept.views }))

/** One file for each, without the pictures of their sheets. */
export async function saveCopy(shelf: Shelf, ...all: Kept[]): Promise<void> {
  if (await deliver(copiesOf(all).map((copy) => copyOf(copy.name, copy))) === 'done') noteCopied(shelf, all)
}

/** Their files are kept somewhere else now. */
export function noteCopied(shelf: Shelf, all: readonly Kept[]): void {
  const copied = Date.now()
  // What was changed in the meantime is not in the file.
  for (const kept of all) shelf.amend(kept, (now) => ({ ...now, uncopied: Math.max(0, now.uncopied - kept.uncopied), copied }))
}

/** Of the open project, wherever it is. */
export const saveCopyOf = ({ project, views }: { project: Project; views: SavedView[] }) => deliver([copyOf(project.name, { project, views })])

/** Gives the project of a file or of a complete copy, or the reason in French why it is refused. The pictures of its sheets are then on this device. */
export async function readFile(file: File, cabinet = openCabinet()): Promise<Opened | string> {
  const read = await unzipped(file).then(async (zip) => {
    if (typeof zip === 'string') return zip
    const { line, rest, files } = zip ?? { ...await parted(file), files: null }
    return { rest, files, text: line.size > LARGEST ? null : await line.text() }
  }).catch(() => null)
  if (!read) return "Ce fichier n'a pas pu être lu. Choisissez-le à nouveau."
  if (typeof read === 'string') return read
  if (read.text === null) return 'Ce fichier est trop lourd : un projet archiBuilder pèse moins de 100 Mo.'
  const copy = readCopy(read.text)
  if (typeof copy === 'string') return copy
  const { project, views } = copy
  const files = read.files ?? copy.files ?? []
  // Without room for them the project still opens, and its sheets say what is missing.
  await unpack(project.sheets, files, read.rest, cabinet).catch(() => undefined)
  const maps = mapsIn(project, files, read.rest)
  return { project, views, ...(maps && { maps }), ...(read.files && { note: LEFT }) }
}

/** What a complete copy does not give back to the app. */
const LEFT = 'Le projet est revenu comme il était au moment de la copie. Ses versions et la liste de ses étapes ne reviennent pas : elles restent dans le fichier ZIP, gardez-le.'
