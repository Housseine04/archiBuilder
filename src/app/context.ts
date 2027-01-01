import { createContext, use } from 'react'
import type { Line } from '../online/line'
import type { Online } from '../online/online'
import type { Desk, DeskState } from './desk'
import { createSelection, type Selection, type SelectionState } from './selection'
import type { Shelf, ShelfState } from './shelf'
import { createStage, type Stage, type StageState } from './stage'
import { useStore } from './store'

/** One open project, with everything that this device keeps. Another project gets another workshop. */
export interface Workshop {
  shelf: Shelf
  online: Online
  /** What the project is online, or null when it is on this device alone. */
  line: Line | null
  desk: Desk
  selection: Selection
  stage: Stage
  /** Something that goes with the open project, such as its sheets: made by the first who asks, shared with the others, and left with the project. */
  own<T extends Owned>(make: (workshop: Workshop) => T): T
  /** Goes to the list of the projects. */
  leave(): void
  dispose(): void
}

interface Owned {
  dispose(): void
}

export const WorkshopContext = createContext<Workshop | null>(null)

export function createWorkshop(around: Pick<Workshop, 'shelf' | 'online' | 'leave'>, desk: Desk, line: Line | null): Workshop {
  const selection = createSelection(desk)
  const stage = createStage(desk, selection)
  const owned = new Map<unknown, Owned>()
  const workshop: Workshop = {
    ...around, desk, line, selection, stage,
    own<T extends Owned>(make: (workshop: Workshop) => T): T {
      const known = owned.get(make) ?? make(workshop)
      owned.set(make, known)
      return known as T
    },
    dispose() {
      for (const one of owned.values()) one.dispose()
      stage.dispose()
      desk.dispose()
    },
  }
  return workshop
}

export function useWorkshop(): Workshop {
  const workshop = use(WorkshopContext)
  if (!workshop) throw new Error('Outside of the app')
  return workshop
}

export const useDesk = <R>(pick: (state: DeskState) => R): R => useStore(useWorkshop().desk.state, pick)
export const useStage = <R>(pick: (state: StageState) => R): R => useStore(useWorkshop().stage.state, pick)
export const useSelection = <R>(pick: (state: SelectionState) => R): R => useStore(useWorkshop().selection.state, pick)
export const useShelf = <R>(pick: (state: ShelfState) => R): R => useStore(useWorkshop().shelf.state, pick)
