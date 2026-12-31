import { createContext, use } from 'react'
import type { Desk, DeskState } from './desk'
import type { Stage, StageState } from './stage'
import { useStore } from './store'

export interface Workshop {
  desk: Desk
  stage: Stage
}

export const WorkshopContext = createContext<Workshop | null>(null)

export function useWorkshop(): Workshop {
  const workshop = use(WorkshopContext)
  if (!workshop) throw new Error('Outside of the app')
  return workshop
}

export const useDesk = <R>(pick: (state: DeskState) => R): R => useStore(useWorkshop().desk.state, pick)
export const useStage = <R>(pick: (state: StageState) => R): R => useStore(useWorkshop().stage.state, pick)
