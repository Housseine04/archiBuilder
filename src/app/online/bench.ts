import { analyse, type Id, type Project } from '../../project'
import type { Shape } from '../../shapes'
import type { Desk, DeskState } from '../desk'
import { createEngine } from '../engine'
import type { SavedView } from '../keep'
import { areViews } from '../projects/trouble'
import { createStore } from '../store'

/** What can be looked at in a project that this device does not own: everything of a desk but the changes. */
export interface Bench extends Pick<Desk, 'state' | 'ask' | 'setHeights' | 'retry' | 'onShapes' | 'dispose'> {
  show(project: Project, change: Partial<DeskState>): void
}

const lookAt = (project: Project) => ({ project, ...analyse(project) })

export function createBench(id: Id, start: Project, views: SavedView[], isLooking = false): Bench {
  const shapes = new Map<Id, Shape>()
  let listener: Parameters<Desk['onShapes']>[0] | null = null
  const state = createStore<DeskState>({ id, example: null, views, ...lookAt(start), land: null, canUndo: false, canRedo: false, isStopped: false })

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
  }, isLooking)
  engine.update(start)

  return {
    state,
    ask: engine.ask,
    setHeights: engine.setHeights,
    show(project, change) {
      const before = state.get().project
      if (project !== before) engine.update(project)
      state.set({ ...(project !== before && lookAt(project)), ...change })
    },
    retry() {
      state.set({ isStopped: false })
      engine.restart(state.get().project)
    },
    onShapes(next) {
      listener = next
      if (shapes.size > 0) next(shapes)
    },
    dispose: engine.dispose,
  }
}

/** Saved views as they came through JSON, where a date is a text. What this version does not understand is left out. */
export const viewsOf = (views: readonly unknown[]): SavedView[] =>
  (JSON.parse(JSON.stringify(views), (key, value: unknown) => (key === 'date' && typeof value === 'string' ? new Date(value) : value)) as unknown[]).filter((view): view is SavedView => areViews([view]))
