import { analyse, createSession, type Command, type Id, type Project, type Question, type RoomShape, type Warning } from '../project'
import type { Land } from '../ground/land'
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
  /** Gives the reason in French when the change is refused, or null. */
  run(label: string, commands: Command[]): string | null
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

export function createDesk(shelf: Shelf, first: Kept): Desk {
  const { id, example } = first
  const shapes = new Map<Id, Shape>()
  let listener: ((shapes: ReadonlyMap<Id, Shape | null>) => void) | null = null
  const start = contentOf(first)
  let session = createSession(start)
  /** Steps taken back that can be done again. */
  let undone = 0

  const lookAt = (project: Project) => ({ project, ...analyse(project) })
  const state = createStore<DeskState>({ id, example, views: first.views, ...lookAt(start), land: null, canUndo: false, canRedo: false, isStopped: false })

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
    const { project } = session
    engine.update(project)
    state.set({ ...lookAt(project), canUndo: session.history().some((step) => !step.undone), canRedo: undone > 0 })
  }

  const keep = (change: Partial<Kept>) => {
    const before = kept()
    shelf.put({ ...before, ...change, changed: Date.now(), uncopied: before.uncopied + 1 })
  }

  function change() {
    show()
    keep({ project: session.project })
  }

  function load(other: Pick<Kept, 'id' | 'example' | 'project' | 'views'>) {
    session = createSession(contentOf(other))
    undone = 0
    state.set({ views: other.views })
    show()
  }

  return {
    state,
    ask: engine.ask,
    run(label, commands) {
      const result = session.run(commands, { author: 'architect', label })
      if (!result.ok) return result.reason
      undone = 0
      change()
      return null
    },
    undo() {
      if (!session.undo()) return
      undone++
      change()
    },
    redo() {
      if (!session.redo()) return
      undone--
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
      engine.restart(session.project)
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
