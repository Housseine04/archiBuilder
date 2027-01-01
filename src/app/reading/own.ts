import type { Id, Project } from '../../core/types'
import { find } from '../../core/values'
import { Lost } from '../../online/api'
import type { SheetState, Work } from '../../reading/exchange'
import { useWorkshop, type Workshop } from '../context'
import { useNavigation } from '../navigation'
import type { SheetPlace } from '../part'
import { createStore, useStore, type Store } from '../store'
import { createGate, type Ask } from './gate'
import { createReadings, deviceHome, onlineHome, type Readings } from './home'
import { readingShelf } from './shelf'

/** What Claude does in the open project. */
export interface ClaudeSide {
  readings: Readings
  /** The sheet whose reading is being reviewed, in the place of the sheets. */
  review: Store<{ sheet: Id | null }>
  /** The last line for Claude, and the sheets that it is for. It serves again when Claude stopped. */
  given: Store<{ work: Work | null; sheets: readonly Id[] }>
  /** Differences with a newer sheet for which the project is right, each with its sheet. */
  left: Store<{ ids: ReadonlySet<string> }>
  dispose(): void
}

/** One for each open project: `workshop.own(openClaude)`. */
export function openClaude({ line, online, desk }: Workshop): ClaudeSide {
  const ask: Ask | null = line && online.client.ask as Ask
  const project = () => desk.state.get().project
  const readings = line && ask
    ? createReadings(onlineHome(ask, line.id), createGate(ask))
    : createReadings(deviceHome(readingShelf(desk.state.get().id), { project, run: (label, commands) => desk.run(label, commands, 'claude') }), null)

  const tried = new Set<string>()
  /** What was read on a sheet goes in the project as soon as the architect says what this sheet shows, or gives its scale. */
  async function takeWaiting() {
    // The server has to know it first.
    if (line && line.state.get().waiting > 0) return
    const waiting = waitingIn(project(), readings.state.get().sheets).filter((one) => !tried.has(one))
    if (waiting.length === 0) return
    for (const one of waiting) tried.add(one)
    try {
      await readings.home.again()
      await readings.refresh()
    } catch (error) {
      // It is tried again once the connection is back.
      if (error instanceof Lost) for (const one of waiting) tried.delete(one)
    }
  }

  const look = async () => {
    await readings.refresh()
    await takeWaiting()
  }
  const lastOfClaude = () => line?.state.get().steps.findLast(({ author }) => author === 'claude')?.id
  let last = lastOfClaude()
  const unlisten = (line ?? desk).state.subscribe(() => {
    const now = lastOfClaude()
    const isNew = now !== last
    last = now
    void (isNew ? look() : takeWaiting()).catch(() => undefined)
  })
  void look().catch(() => undefined)
  return {
    readings, dispose: unlisten,
    review: createStore<{ sheet: Id | null }>({ sheet: null }),
    given: createStore<{ work: Work | null; sheets: readonly Id[] }>({ work: null, sheets: [] }),
    left: createStore<{ ids: ReadonlySet<string> }>({ ids: new Set() }),
  }
}

/** The sheets whose reading has given nothing yet, each with what is known of it now. */
const waitingIn = (project: Project, sheets: ReadonlyMap<Id, SheetState> | null): string[] =>
  [...sheets?.values() ?? []].flatMap(({ sheet, reading }) => {
    const entry = find(project.sheets, sheet)
    return reading?.used.length === 0 && entry && entry.shows.kind !== 'unknown' ? [JSON.stringify([sheet, entry.shows, entry.placed])] : []
  })

export const useClaude = (): ClaudeSide => useWorkshop().own(openClaude)

/** Opens what was read on a sheet, over the sheet, from wherever it is asked. */
export function useReview(): (sheet: Id) => void {
  const { review } = useClaude()
  const { openSheet } = useNavigation()
  return (sheet) => {
    review.set({ sheet })
    openSheet({ sheet })
  }
}

/** The sheet to review in the place of the sheets, unless they are opened for something else. */
export function useReviewed(focus: SheetPlace | null): Id | null {
  const sheet = useStore(useClaude().review, (one) => one.sheet)
  return focus && (focus.sheet !== sheet || focus.at) ? null : sheet
}
