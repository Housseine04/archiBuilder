import { apply } from '../../core'
import type { Id, Project } from '../../core/types'
import { blank, contentOf, type Desk } from '../desk'
import { EXAMPLES } from '../examples'
import { deliver } from '../export/deliver'
import type { Kept, SavedView } from '../keep'
import type { Shelf } from '../shelf'
import { copyOf, readCopy } from './file'

/** Changes since the last copy that are worth a reminder. A copy in a file is the only one outside of this device. */
const MANY = 50
/** A project of a large building weighs less than a tenth of this, in bytes. */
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
  return add(shelf, { ...project, name: `${project.name} (copie)` }, kept.views)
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

export const takeBack = (shelf: Shelf, kept: Kept): void => shelf.amend(kept, (now) => ({ ...now, removed: null }))

/** One file for each. */
export async function saveCopy(shelf: Shelf, ...all: Kept[]): Promise<void> {
  if (await deliver(all.map((kept) => copyOf(nameOf(kept), { project: contentOf(kept), views: kept.views }))) !== 'done') return
  const copied = Date.now()
  // What was changed in the meantime is not in the file.
  for (const kept of all) shelf.amend(kept, (now) => ({ ...now, uncopied: Math.max(0, now.uncopied - kept.uncopied), copied }))
}

/** Gives what the project is kept under, or the reason in French why the file is refused. */
export async function openFile(shelf: Shelf, file: File): Promise<{ id: Id } | string> {
  if (file.size > LARGEST) return 'Ce fichier est trop lourd : un projet archiBuilder pèse moins de 100 Mo.'
  const text = await file.text().catch(() => null)
  if (text === null) return "Ce fichier n'a pas pu être lu. Choisissez-le à nouveau."
  const copy = readCopy(text)
  return typeof copy === 'string' ? copy : { id: add(shelf, copy.project, copy.views, Date.now()) }
}
