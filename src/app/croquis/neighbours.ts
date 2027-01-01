import { useSyncExternalStore } from 'react'
import type { Neighbour } from '../../croquis'
import { openAround } from '../around/own'
import { useDesk, useWorkshop, type Workshop } from '../context'

const NOBODY: readonly Neighbour[] = []
const never = () => () => undefined

/** What stands beside the building, once its surroundings are there. The same list until they change. */
export const neighboursOf = (workshop: Workshop): readonly Neighbour[] =>
  (workshop.desk.state.get().project.settings.around ? workshop.own(openAround).state.get().model?.beside ?? NOBODY : NOBODY)

/** The same, once the maps are read and the surroundings are made: what is exported is not made again. */
export async function neighboursReady(workshop: Workshop): Promise<readonly Neighbour[]> {
  if (!workshop.desk.state.get().project.settings.around) return NOBODY
  const { state } = workshop.own(openAround)
  if (state.get().isWorking) {
    await new Promise<void>((resolve) => {
      const off = state.subscribe(() => {
        if (state.get().isWorking) return
        off()
        resolve()
      })
    })
  }
  return neighboursOf(workshop)
}

export function useNeighbours(): readonly Neighbour[] {
  const workshop = useWorkshop()
  const isSomewhere = useDesk((state) => state.project.settings.around !== undefined)
  return useSyncExternalStore(isSomewhere ? workshop.own(openAround).state.subscribe : never, () => neighboursOf(workshop))
}
