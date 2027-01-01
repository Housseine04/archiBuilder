import { conflicts } from '../../src/core/put'
import { isLinked, withPatch, type Patch } from '../../src/core/session'
import type { Author, Project } from '../../src/core/types'
import type { Step } from '../../src/online/types'
import { createTexts, type Store } from '../store'

interface Row {
  n: number
  id: string
  request: string | null
  label: string
  author: Author
  at: number
  /** Null while the step stands. Steps taken back together have the same number, the last ones the highest. 0: they can no longer be done again. */
  undone: number | null
}

export interface Found extends Step {
  n: number
  patch: Patch
}

/** What a step changed stays for that many steps. Older ones are only named. */
const KEPT = 2000

const stepOf = ({ id, request, label, author, at, undone }: Row): Step => ({ id, label, author, at, undone: undone !== null, ...(request !== null && { request }) })

/** The steps of a project, in the order in which the server accepted them. It follows the rules of the session of the core. */
export function createHistory(store: Store) {
  store.all('CREATE TABLE IF NOT EXISTS steps (n INTEGER PRIMARY KEY, id TEXT UNIQUE, request TEXT, label TEXT, author TEXT, at INTEGER, undone INTEGER)')
  const texts = createTexts(store)
  const patchOf = (n: number): Patch | null => {
    const text = texts.read(`step ${n}`)
    return text === null ? null : new Map(JSON.parse(text) as Array<[string, never]>)
  }
  const found = (row: Row): Found | null => {
    const patch = patchOf(row.n)
    return patch && { ...stepOf(row), n: row.n, patch }
  }

  /** Those that still stand, the last one first, as long as what they changed is kept. */
  function* standing(): Generator<Found> {
    let last = Number.MAX_SAFE_INTEGER
    for (;;) {
      const [row] = store.all<Row>('SELECT * FROM steps WHERE undone IS NULL AND n < ? ORDER BY n DESC LIMIT 1', last)
      const step = row && found(row)
      if (!step) return
      yield step
      last = step.n
    }
  }

  const without = (project: Project, steps: readonly Found[]) => steps.reduceRight((state, step) => withPatch(state, step.patch, 'before'), project)
  const conflictsWithout = (project: Project, steps: readonly Found[]) => conflicts(without(project, steps), new Set(steps.flatMap((step) => [...step.patch.keys()])))

  return {
    without,

    add(step: Omit<Step, 'undone'>, patch: Patch) {
      store.all('UPDATE steps SET undone = 0 WHERE undone > 0')
      const { id, request, label, author, at } = step
      const [{ n }] = store.all<{ n: number }>('INSERT INTO steps (id, request, label, author, at) VALUES (?, ?, ?, ?, ?) RETURNING n', id, request ?? null, label, author, at) as [{ n: number }]
      texts.write(`step ${n}`, JSON.stringify([...patch]))
      texts.remove(`step ${n - KEPT}`)
    },

    setUndone(steps: readonly Found[], undone: number | null) {
      for (const { n } of steps) store.all('UPDATE steps SET undone = ? WHERE n = ?', undone, n)
    },

    /** The last step, with the rest of its request, and those before it that the building cannot keep without them. Oldest first. */
    last(project: Project): Found[] {
      const taken: Found[] = []
      for (const step of standing()) {
        const isSame = taken[0]?.request !== undefined && taken[0].request === step.request
        if (taken.length > 0 && !isSame && conflictsWithout(project, taken).size === 0) break
        taken.unshift(step)
      }
      return taken
    },

    /** Those that were taken back last, to be done again. Oldest first. */
    lastUndone: (): Found[] => store.all<Row>('SELECT * FROM steps WHERE undone > 0 AND undone = (SELECT max(undone) FROM steps) ORDER BY n').flatMap((row) => found(row) ?? []),

    /** One step with the rest of its request, and the later ones that depend on them. Null when it does not stand or is too old. */
    depending(project: Project, id: string): { parts: Found[]; dependents: Found[] } | null {
      const [row] = store.all<Row>('SELECT * FROM steps WHERE id = ? AND undone IS NULL', id)
      const [first] = row ? store.all<Row>('SELECT * FROM steps WHERE undone IS NULL AND (n = ? OR request = ?) ORDER BY n LIMIT 1', row.n, row.request) : []
      if (!row || !first) return null
      const all: Found[] = []
      for (const step of standing()) {
        if (step.n < first.n) break
        all.unshift(step)
      }
      if (all[0]?.n !== first.n) return null
      const isPart = (step: Found) => step.n === row.n || (row.request !== null && step.request === row.request)
      const parts = all.filter(isPart)
      const others = all.filter((step) => !isPart(step))
      const linked = others.filter((step) => parts.some((part) => step.n > part.n && isLinked(step.patch, part.patch)))
      if (linked.length > 0) return { parts, dependents: linked }
      const conflicting = conflictsWithout(project, parts)
      return { parts, dependents: conflicting.size === 0 ? [] : others.filter((step) => [...step.patch.keys()].some((key) => conflicting.has(key))) }
    },

    canUndo: () => standing().next().done !== true,
    canRedo: () => store.all('SELECT 1 FROM steps WHERE undone > 0 LIMIT 1').length > 0,

    /** Oldest first, before a step or up to the last one. */
    page(before: string | null, count: number): { steps: Step[]; hasOlder: boolean } {
      const rows = store.all<Row>('SELECT * FROM steps WHERE n < coalesce((SELECT n FROM steps WHERE id = ?), ?) ORDER BY n DESC LIMIT ?', before, Number.MAX_SAFE_INTEGER, count + 1)
      return { steps: rows.slice(0, count).reverse().map(stepOf), hasOlder: rows.length > count }
    },
    some: (ids: Iterable<string>): Step[] => [...ids].flatMap((id) => store.all<Row>('SELECT * FROM steps WHERE id = ?', id)).sort((a, b) => a.n - b.n).map(stepOf),
  }
}
