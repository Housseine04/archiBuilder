import type { Id, Project } from '../../core/types'
import { openCabinet } from '../../sheets/cabinet'
import { deviceFiles, filesOf, sweep } from '../../sheets/files'
import { useWorkshop, type Workshop } from '../context'
import { troubleOf } from '../projects/trouble'
import type { Shelf } from '../shelf'
import { createStore, type Store } from '../store'
import type { Arrivals } from './arrivals'
import { createDrawer, type Drawer } from './drawer'
import { onlineFiles, type OnlineFiles } from './online-files'
import { createUnderlay, type Underlay } from './underlay'

/** The architect's own sheets in the open project. */
export interface SheetsSide {
  drawer: Drawer
  /** Under the plan that is drawn. */
  underlay: Underlay
  /** What is about to be added. It waits while the architect looks at another screen. */
  adding: Store<{ arrivals: Arrivals | null }>
  /** Null for a project that is on this device alone. */
  online: OnlineFiles | null
  dispose(): void
}

/** The device is tidied once the project is open, in milliseconds. */
const QUIET = 10_000

/** One for each open project: `workshop.own(openSheets)`. */
export function openSheets({ desk, shelf, online, line }: Workshop): SheetsSide {
  const cabinet = openCabinet()
  const remote = line && onlineFiles(online.files, line.id, cabinet)
  const drawer = createDrawer(remote ?? deviceFiles(cabinet))
  const underlay = createUnderlay(drawer)
  const adding = createStore<{ arrivals: Arrivals | null }>({ arrivals: null })

  let known: Project['sheets'] | null = null
  const complete = () => {
    const { sheets } = desk.state.get().project
    if (sheets === known) return
    known = sheets
    if (Object.values(sheets).some(({ file }) => file)) void remote?.complete(sheets)
  }
  complete()
  const offs = remote ? [desk.state.subscribe(complete), online.connection.onBack(() => {
    known = null
    complete()
  })] : []
  const timer = setTimeout(() => void usedHere(shelf).then((used) => used && sweep(cabinet, used, Date.now())).catch(() => undefined), QUIET)

  return {
    drawer, underlay, adding, online: remote,
    dispose() {
      clearTimeout(timer)
      for (const off of offs) off()
      adding.get().arrivals?.dispose()
      underlay.dispose()
      drawer.dispose()
    },
  }
}

/** What the projects of this device need, also those that were deleted and can be taken back. Null when one of them is not understood here. */
async function usedHere(shelf: Shelf): Promise<Set<Id> | null> {
  const all = [...shelf.state.get().all.values()]
  if (!shelf.isRead || all.some((kept) => troubleOf(kept) !== null)) return null
  return new Set((await Promise.all(all.map(({ project }) => filesOf(project?.sheets ?? {})))).flat())
}

export const useSheetsSide = (): SheetsSide => useWorkshop().own(openSheets)
