import type { ProjectCard, Storage } from '../../src/online/types'
import { ALL_FILES, KEEPING } from '../limits'
import { missing, Refusal } from '../refusal'
import type { Store } from '../store'

interface Row {
  id: string
  name: string
  created: number
  changed: number
  archived: number
  removed: number | null
  used: number
}

const cardOf = ({ id, name, created, changed, archived, removed, used }: Row): ProjectCard =>
  ({ id, name, created, changed, isArchived: archived === 1, removed: removed === null ? null : { at: removed, ends: removed + KEEPING }, used })

/** The list of the projects. What each one holds is in its own object. */
export function createProjectList(store: Store, now: () => number, wakeAt: (time: number) => void) {
  store.all('CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, name TEXT, created INTEGER, changed INTEGER, archived INTEGER, removed INTEGER, used INTEGER) WITHOUT ROWID')
  const find = (id: string) => store.all<Row>('SELECT * FROM projects WHERE id = ?', id)[0]
  const card = (id: string): ProjectCard => {
    const row = find(id)
    if (!row) throw missing()
    return cardOf(row)
  }
  const isThere = (id: string) => find(id)?.removed === null
  const storage = (): Storage =>
    ({ used: store.all<{ used: number }>('SELECT coalesce(sum(used), 0) AS used FROM projects')[0]!.used, limit: ALL_FILES })

  return {
    all: (): { projects: ProjectCard[]; storage: Storage } =>
      ({ projects: store.all<Row>('SELECT * FROM projects ORDER BY changed DESC').map(cardOf), storage: storage() }),
    storage,
    card,
    /** Null for an identifier that was never used, or whose project is gone for good. */
    known: (id: string): ProjectCard | null => (find(id) ? card(id) : null),
    isThere,
    /** The projects that can be opened now. */
    there: () => store.all<{ id: string }>('SELECT id FROM projects WHERE removed IS NULL').map(({ id }) => id),
    add(id: string, name: string): ProjectCard {
      if (find(id) && !isThere(id)) throw new Refusal('refused', 'Ce projet est dans la corbeille. Reprenez-le avant de continuer.')
      store.all('INSERT INTO projects VALUES (?, ?, ?, ?, 0, NULL, 0) ON CONFLICT DO NOTHING', id, name, now(), now())
      return card(id)
    },
    touch(id: string, name: string) { store.all('UPDATE projects SET name = ?, changed = ? WHERE id = ?', name, now(), id) },
    setUsed(id: string, used: number) { store.all('UPDATE projects SET used = ? WHERE id = ?', used, id) },
    setArchived(id: string, isArchived: boolean) { store.all('UPDATE projects SET archived = ? WHERE id = ?', isArchived ? 1 : 0, id) },
    remove(id: string): ProjectCard {
      if (isThere(id)) {
        store.all('UPDATE projects SET removed = ? WHERE id = ?', now(), id)
        wakeAt(now() + KEEPING)
      }
      return card(id)
    },
    takeBack(id: string): ProjectCard {
      // After its end, its content may be half gone.
      const { removed } = card(id)
      if (removed && removed.ends <= now()) throw missing()
      store.all('UPDATE projects SET removed = NULL WHERE id = ?', id)
      return card(id)
    },
    /** Those whose time to be taken back is over. */
    over: () => store.all<{ id: string }>('SELECT id FROM projects WHERE removed <= ?', now() - KEEPING).map(({ id }) => id),
    forget(id: string) { store.all('DELETE FROM projects WHERE id = ?', id) },
    /** When the time of the next one is over. */
    nextEnd(): number | null {
      const first = store.all<{ first: number | null }>('SELECT min(removed) AS first FROM projects')[0]!.first
      return first === null ? null : first + KEEPING
    },
  }
}
