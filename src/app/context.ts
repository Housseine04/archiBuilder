import { createContext, use } from 'react'
import type { Id } from '../core/types'
import { createDesk, type Desk, type DeskState } from './desk'
import type { Kept } from './keep'
import { createSelection, type Selection } from './selection'
import type { Shelf, ShelfState } from './shelf'
import { createStage, type Stage, type StageState } from './stage'
import { useStore } from './store'

/** One open project, with everything that this device keeps. Another project gets another workshop. */
export interface Workshop {
  shelf: Shelf
  desk: Desk
  selection: Selection
  stage: Stage
  /** Goes to the list of the projects. */
  leave(): void
}

export const WorkshopContext = createContext<Workshop | null>(null)

export function createWorkshop(shelf: Shelf, first: Kept, leave: () => void): Workshop {
  const desk = createDesk(shelf, first)
  const selection = createSelection(desk)
  return { shelf, desk, selection, stage: createStage(desk, selection), leave }
}

export function disposeOf({ desk, stage }: Workshop) {
  stage.dispose()
  desk.dispose()
}

export function useWorkshop(): Workshop {
  const workshop = use(WorkshopContext)
  if (!workshop) throw new Error('Outside of the app')
  return workshop
}

export const useDesk = <R>(pick: (state: DeskState) => R): R => useStore(useWorkshop().desk.state, pick)
export const useStage = <R>(pick: (state: StageState) => R): R => useStore(useWorkshop().stage.state, pick)
export const useSelection = (): readonly Id[] => useStore(useWorkshop().selection.state, (state) => state.ids)
export const useShelf = <R>(pick: (state: ShelfState) => R): R => useStore(useWorkshop().shelf.state, pick)
