import { analyse, createSession, type Command, type Id, type Project, type Question, type RoomShape, type Session, type Warning } from '../project'
import type { Shape } from '../shapes'
import { createEngine, type Engine } from './engine'
import { EXAMPLES, type ExampleId } from './examples'
import type { Keeper, Kept, SavedView } from './keep'
import { createStore, type Store } from './store'

export interface DeskState {
  example: ExampleId
  project: Project
  questions: Question[]
  warnings: Warning[]
  rooms: ReadonlyMap<Id, RoomShape>
  views: SavedView[]
  canUndo: boolean
  canRedo: boolean
  /** `refused` when this device keeps nothing, `overtaken` when another tab was faster and its version stays. */
  keeping: 'kept' | 'refused' | 'overtaken'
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
  open(example: ExampleId): void
  /** Forgets every change made to this example. */
  reset(): void
  retry(): void
  /** The first call is told of every volume already made. */
  onShapes(listener: (shapes: ReadonlyMap<Id, Shape | null>) => void): void
}

export function createDesk(keeper: Keeper, all: Kept[]): Desk {
  const kept = new Map(all.map((one) => [one.example, one]))
  const shapes = new Map<Id, Shape>()
  let listener: ((shapes: ReadonlyMap<Id, Shape | null>) => void) | null = null
  let session: Session
  /** Steps taken back that can be done again. */
  let undone = 0

  const stateOf = (example: ExampleId): Pick<DeskState, 'example' | 'project' | 'views'> => {
    const { project, views } = kept.get(example) ?? { project: null, views: [] }
    return { example, project: project ?? EXAMPLES[example].make(), views }
  }
  const lookAt = (project: Project) => ({ project, ...analyse(project) })
  const first = stateOf(all[0]?.example ?? 'villa')
  session = createSession(first.project)
  const state = createStore<DeskState>({ ...first, ...lookAt(first.project), canUndo: false, canRedo: false, keeping: 'kept', isStopped: false })

  const engine = createEngine({
    shapes(made) {
      for (const [id, shape] of made) {
        if (shape) shapes.set(id, shape)
        else shapes.delete(id)
      }
      listener?.(made)
    },
    stopped: () => state.set({ isStopped: true }),
  })
  engine.update(first.project, null)

  /** When each project was last read or written here. Any other time in the storage comes from another tab. */
  const seen = new Map(all.map(({ example, at }) => [example, at]))
  const due = new Set<ExampleId>()
  // One thing after the other. The last state is always written, even when changes come faster than the device keeps them.
  let storage = Promise.resolve()
  const next = (job: () => Promise<void>) => { storage = storage.then(job, job) }

  function keep(project: Project | null) {
    const { example, views } = state.get()
    kept.set(example, { example, project, views, at: Date.now() })
    due.add(example)
    next(write)
  }

  async function write() {
    for (const example of due) {
      due.delete(example)
      const keeping = await writeOne(kept.get(example)!).catch(() => 'refused' as const)
      if (keeping !== state.get().keeping) state.set({ keeping })
    }
  }

  async function writeOne(mine: Kept): Promise<'kept' | 'overtaken'> {
    const { example } = mine
    const before = await keeper.write(mine)
    const isOvertaken = before !== undefined && before.at !== seen.get(example)
    seen.set(example, mine.at)
    if (!isOvertaken) return 'kept'
    // What the other tab has written goes back. What was changed here is asked again.
    const theirs = { ...before, at: mine.at + 1 }
    await keeper.write(theirs)
    due.delete(example)
    takeIn(theirs)
    return 'overtaken'
  }

  async function readAgain() {
    for (const other of await keeper.all().catch(() => [])) {
      if (!due.has(other.example) && other.at > (seen.get(other.example) ?? 0)) takeIn(other)
    }
  }
  keeper.onChange(() => next(readAgain))

  function takeIn(other: Kept) {
    const { example, at } = other
    const isSame = contentOf(kept.get(example)) === contentOf(other)
    kept.set(example, other)
    seen.set(example, at)
    if (example === state.get().example && !isSame) load(example)
  }

  function show(changed: Parameters<Engine['update']>[1]) {
    const { project } = session
    engine.update(project, changed)
    state.set({ ...lookAt(project), canUndo: session.history().some((step) => !step.undone), canRedo: undone > 0 })
  }

  function changeTo(changed: Parameters<Engine['update']>[1]) {
    show(changed)
    keep(session.project)
  }

  function load(example: ExampleId) {
    const wanted = stateOf(example)
    session = createSession(wanted.project)
    undone = 0
    state.set(wanted)
    show(null)
  }

  function start(example: ExampleId) {
    load(example)
    keep(kept.get(example)?.project ?? null)
  }

  return {
    state,
    ask: engine.ask,
    run(label, commands) {
      const result = session.run(commands, { author: 'architect', label })
      if (!result.ok) return result.reason
      undone = 0
      changeTo(result.changed)
      return null
    },
    undo() {
      const result = session.undo()
      if (!result) return
      undone++
      changeTo(result.changed)
    },
    redo() {
      const result = session.redo()
      if (!result) return
      undone--
      changeTo(result.changed)
    },
    saveViews(views) {
      state.set({ views })
      keep(kept.get(state.get().example)?.project ?? null)
    },
    open: start,
    reset() {
      const { example } = state.get()
      kept.delete(example)
      start(example)
    },
    retry() {
      state.set({ isStopped: false })
      engine.restart(session.project)
    },
    onShapes(next) {
      listener = next
      if (shapes.size > 0) next(shapes)
    },
  }
}

/** Opening a project writes it again without any change. */
const contentOf = (one: Kept | undefined) => JSON.stringify([one?.project ?? null, one?.views ?? []])
