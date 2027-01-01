import type { Session } from '../core/session'
import type { Author } from '../core/types'
import type { Land } from '../ground/types'
import { analyse, createSession, type Command, type Id, type Project, type Question, type RoomShape, type Warning } from '../project'
import type { Shape } from '../shapes'
import { createEngine, type Engine } from './engine'
import { EXAMPLES, type ExampleId } from './examples'
import { VERSION, type Kept, type SavedView } from './keep'
import { troubleOf } from './projects/trouble'
import type { Shelf } from './shelf'
import { createStore, type Store } from './store'

export interface DeskState {
  /** What this device keeps the project under. */
  id: Id
  /** The invented building that it is, or null for a project of the architect. */
  example: ExampleId | null
  project: Project
  questions: Question[]
  warnings: Warning[]
  rooms: ReadonlyMap<Id, RoomShape>
  /** The ground around the building, or null while a flat one is enough. It follows a change a little later. */
  land: Land | null
  views: SavedView[]
  canUndo: boolean
  canRedo: boolean
  /** The calculation stopped. */
  isStopped: boolean
}

/** The open project: every change goes through here, is calculated, and stays on the device. */
export interface Desk {
  state: Store<DeskState>
  ask: Engine['ask']
  setHeights: Engine['setHeights']
  /** Gives the reason in French when the change is refused, or null. `author` is for what Claude proposes in a project of this device: online, the server writes it. */
  run(label: string, commands: Command[], author?: Author): string | null
  undo(): void
  redo(): void
  saveViews(views: SavedView[]): void
  /** Forgets every change made to this example. */
  reset(): void
  retry(): void
  /** The first call is told of every volume already made. */
  onShapes(listener: (shapes: ReadonlyMap<Id, Shape | null>) => void): void
  dispose(): void
}

/** The project as it is kept, or an example that was not changed yet. */
export const contentOf = ({ id, example, project }: Pick<Kept, 'id' | 'example' | 'project'>): Project => {
  if (project) return project
  if (!example) throw new Error(`Nothing is kept of ${id}`)
  return EXAMPLES[example].make()
}

/** What is not kept yet. */
export const blank = (id: Id, example: ExampleId | null, project: Project | null): Kept =>
  ({ version: VERSION, id, revision: 0, example, project, views: [], opened: 0, changed: 0, uncopied: 0, removed: null })

/** The steps of a project, and how many of them were taken back and can be done again. */
interface Past {
  session: Session
  undone: number
}

/** Those of every project opened since the app started, so that a look at another one forgets none. */
const pasts = new WeakMap<Shelf, Map<Id, Past>>()

function pastOf(shelf: Shelf, kept: Kept): Past {
  const all = pasts.get(shelf) ?? new Map<Id, Past>()
  pasts.set(shelf, all)
  const known = all.get(kept.id)
  // Changed elsewhere since then, its steps lead nowhere.
  const past = known && known.session.project === kept.project ? known : { session: createSession(contentOf(kept)), undone: 0 }
  all.set(kept.id, past)
  return past
}

export function createDesk(shelf: Shelf, first: Kept): Desk {
  const { id, example } = first
  const shapes = new Map<Id, Shape>()
  let listener: ((shapes: ReadonlyMap<Id, Shape | null>) => void) | null = null
  let past = pastOf(shelf, first)
  const start = past.session.project

  const lookAt = (project: Project) => ({ project, ...analyse(project) })
  const steps = () => ({ canUndo: past.session.history().some((step) => !step.undone), canRedo: past.undone > 0 })
  const state = createStore<DeskState>({ id, example, views: first.views, ...lookAt(start), land: null, ...steps(), isStopped: false })

  const engine = createEngine({
    shapes(made) {
      for (const [id, shape] of made) {
        if (shape) shapes.set(id, shape)
        else shapes.delete(id)
      }
      listener?.(made)
    },
    land: (land) => state.set({ land }),
    stopped: () => state.set({ isStopped: true }),
  })
  engine.update(start)

  const kept = () => shelf.state.get().all.get(id) ?? first
  shelf.open(kept())
  const unlisten = shelf.onTheirs((other) => {
    if (other.id === id && other.removed === null && !troubleOf(other)) load(other)
  })

  function show() {
    const { project } = past.session
    engine.update(project)
    state.set({ ...lookAt(project), ...steps() })
  }

  const keep = (change: Partial<Kept>) => {
    const before = kept()
    shelf.put({ ...before, ...change, changed: Date.now(), uncopied: before.uncopied + 1 })
  }

  function change() {
    show()
    keep({ project: past.session.project })
  }

  function load(other: Kept) {
    past = pastOf(shelf, other)
    state.set({ views: other.views })
    show()
  }

  return {
    state,
    ask: engine.ask,
    setHeights: engine.setHeights,
    run(label, commands, author = 'architect') {
      const result = past.session.run(commands, { author, label })
      if (!result.ok) return result.reason
      past.undone = 0
      change()
      return null
    },
    undo() {
      if (!past.session.undo()) return
      past.undone++
      change()
    },
    redo() {
      if (!past.session.redo()) return
      past.undone--
      change()
    },
    saveViews(views) {
      state.set({ views })
      keep({ views })
    },
    reset() {
      const fresh = blank(id, example, null)
      load(fresh)
      shelf.put({ ...fresh, opened: kept().opened })
    },
    retry() {
      state.set({ isStopped: false })
      engine.restart(past.session.project)
    },
    onShapes(next) {
      listener = next
      if (shapes.size > 0) next(shapes)
    },
    dispose() {
      unlisten()
      engine.dispose()
    },
  }
}
