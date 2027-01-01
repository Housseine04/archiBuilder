import { useSyncExternalStore } from 'react'
import type { Neighbour } from '../../croquis'
import { openAround } from '../around/own'
import { useDesk, useWorkshop, type Workshop } from '../context'

const NOBODY: readonly Neighbour[] = []
const never = () => () => undefined

/** What stands beside the building, once its surroundings are there. The same list until they change. */
export const neighboursOf = (workshop: Workshop): readonly Neighbour[] =>
  (workshop.desk.state.get().project.settings.around ? workshop.own(openAround).state.get().model?.beside ?? NOBODY : NOBODY)

export function useNeighbours(): readonly Neighbour[] {
  const workshop = useWorkshop()
  const isSomewhere = useDesk((state) => state.project.settings.around !== undefined)
  return useSyncExternalStore(isSomewhere ? workshop.own(openAround).state.subscribe : never, () => neighboursOf(workshop))
}
