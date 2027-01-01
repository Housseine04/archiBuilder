import { apply } from '../../core'
import type { Id, Project } from '../../core/types'
import { blank, contentOf, type Desk } from '../desk'
import { EXAMPLES } from '../examples'
import { deliver } from '../export/deliver'
import type { Kept, SavedView } from '../keep'
import { PARTS } from '../part-list'
import type { Shelf } from '../shelf'
import { copyOf, readCopy } from './file'

/** Changes since the last copy that are worth a reminder. A copy in a file is the only one outside of this device. */
const MANY = 50
/** A project of a large building weighs less than a tenth of this, in bytes. */
const LARGEST = 100 * 1024 * 1024

export const needsCopy = ({ example, uncopied }: Pick<Kept, 'example' | 'uncopied'>) => example === null && uncopied >= MANY
export const uncopiedText = (count: number) => `${count} changements depuis la dernière copie`

/** The name of a project, even of one that cannot be opened. */
export function nameOf({ example, project }: Pick<Kept, 'example' | 'project'>): string {
  if (example) return EXAMPLES[example].name
  const name: unknown = project?.name
  return typeof name === 'string' && name.trim() ? name : 'Projet sans nom'
}

/** Puts a new project on the device and gives what it is kept under. */
export function add(shelf: Shelf, project: Project, views: SavedView[] = []): Id {
  const id = crypto.randomUUID()
  shelf.put({ ...blank(id, null, { ...project, id }), views, changed: Date.now() })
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
  shelf.put({ ...kept, project: result.project, changed: Date.now(), uncopied: kept.uncopied + 1 })
  return null
}

/** One file for each. */
export async function saveCopy(shelf: Shelf, ...all: Kept[]): Promise<void> {
  if (await deliver(all.map((kept) => copyOf(nameOf(kept), { project: contentOf(kept), views: kept.views }))) !== 'done') return
  for (const kept of all) {
    // What was changed in the meantime is not in the file.
    const now = shelf.state.get().all.get(kept.id) ?? kept
    shelf.put({ ...now, uncopied: now.uncopied - kept.uncopied })
  }
}

/** Of the open project, wherever it is. */
export const saveCopyOf = ({ project, views }: { project: Project; views: SavedView[] }) => deliver([copyOf(project.name, { project, views })])

/** Gives the project of a file, or the reason in French why it is refused. */
export const readFile = async (file: File) => readCopy(file.size > LARGEST ? '' : await file.text().catch(() => ''))
