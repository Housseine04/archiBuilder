import type { Project } from '../../core/types'
import type { Line } from '../../online/line'
import type { Shared, Views } from '../../online/types'
import type { Desk } from '../desk'
import { createBench, viewsOf } from './bench'

/** The open project when it is online: each change goes to the server, and those of the other devices appear. */
export function createOnlineDesk(line: Line): Desk {
  const first = line.state.get()
  const bench = createBench(line.id, first.project, viewsOf(first.views))
  /** What the screen shows of the line. Turned into views once, so that nothing is drawn again for nothing. */
  let shown = { views: first.views, read: viewsOf(first.views) }

  function follow() {
    const { project, views, canUndo, canRedo } = line.state.get()
    if (views !== shown.views) shown = { views, read: viewsOf(views) }
    bench.show(project, { views: shown.read, canUndo, canRedo })
  }
  follow()
  const unlisten = line.state.subscribe(follow)

  return {
    ...bench,
    run: (label, commands) => line.change({ do: 'run', label, commands }),
    undo() { line.change({ do: 'undo' }) },
    redo() { line.change({ do: 'redo' }) },
    saveViews(views) { line.change({ do: 'views', views }) },
    // Only an example has an origin to go back to.
    reset: () => undefined,
    dispose() {
      unlisten()
      bench.dispose()
      line.dispose()
    },
  }
}

/** What a client looks at. */
export function createGuestDesk({ project, title, views }: Shared): Desk {
  // The server keeps the title block for itself. The sheets need one, and the title of the link is all that the client may read there.
  const settings = { ...project.settings, titleBlock: { project: title, client: '', author: '' } }
  return createStillDesk({ ...project, name: title, settings }, views, 'Ce lien permet seulement de regarder.')
}

/** A project in which nothing can be changed. `why` is the answer to who tries. */
export function createStillDesk(project: Project, views: Views, why: string): Desk {
  const bench = createBench(project.id, project, viewsOf(views), true)
  const nothing = () => undefined
  return { ...bench, run: () => why, undo: nothing, redo: nothing, saveViews: nothing, reset: nothing }
}
