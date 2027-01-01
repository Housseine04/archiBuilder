import type { Id } from '../../core/types'
import { useWorkshop, type Workshop } from '../context'
import { createStore, type Store } from '../store'
import { createGate, type Ask } from './gate'
import { createReadings, deviceHome, onlineHome, type Readings } from './home'
import { readingShelf } from './shelf'

/** What Claude does in the open project. */
export interface ClaudeSide {
  readings: Readings
  /** The sheet whose reading is being reviewed, in the place of the sheets. */
  review: Store<{ sheet: Id | null }>
  dispose(): void
}

/** One for each open project: `workshop.own(openClaude)`. */
export function openClaude({ line, online, desk }: Workshop): ClaudeSide {
  const ask: Ask | null = line && online.client.ask as Ask
  const readings = line && ask
    ? createReadings(onlineHome(ask, line.id), createGate(ask))
    : createReadings(deviceHome(readingShelf(desk.state.get().id), {
      project: () => desk.state.get().project,
      run: (label, commands) => desk.run(label, commands, 'claude'),
    }), null)
  const look = () => void readings.refresh().catch(() => undefined)
  const lastOfClaude = () => line?.state.get().steps.findLast(({ author }) => author === 'claude')?.id
  let last = lastOfClaude()
  const unlisten = line?.state.subscribe(() => {
    const now = lastOfClaude()
    if (now === last) return
    last = now
    look()
  })
  look()
  return { readings, review: createStore<{ sheet: Id | null }>({ sheet: null }), dispose: () => unlisten?.() }
}

export const useClaude = (): ClaudeSide => useWorkshop().own(openClaude)
