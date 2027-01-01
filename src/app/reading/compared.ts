import { useMemo } from 'react'
import type { Sheet } from '../../core/types'
import { compare, propose, type Difference, type KeptReading, type Note } from '../../reading'
import { useDesk } from '../context'
import { useStore } from '../store'
import { isElsewhere } from './marks'
import { useClaude } from './own'

export interface Compared {
  /** Its corners were corrected since: what was read lies elsewhere on the picture. */
  isMoved: boolean
  /** Between the sheet and the project, without those that the architect left as they are. */
  differences: readonly Difference[]
  /** What was read and not taken, with the reason. */
  notes: readonly Note[]
}

const NOTHING: Compared = { isMoved: false, differences: [], notes: [] }

/** A reading beside the project as it is now. */
export function useCompared(sheet: Sheet, reading: KeptReading | null): Compared {
  const project = useDesk((state) => state.project)
  const leftOut = useStore(useClaude().left, ({ ids }) => ids)
  const all = useMemo((): Compared => {
    if (!reading) return NOTHING
    const isMoved = isElsewhere(project, reading)
    const { differences, notes } = (isMoved ? null : compare(project, reading)) ?? NOTHING
    // A sheet read again on a storey that is already drawn says the same thing twice.
    return { isMoved, differences, notes: [...new Map([...propose(project, [reading]).notes, ...notes].map((note) => [note.text, note])).values()] }
  }, [project, reading])
  return useMemo(() => ({ ...all, differences: all.differences.filter(({ id }) => !leftOut.has(`${sheet.id} ${id}`)) }), [all, leftOut, sheet.id])
}
