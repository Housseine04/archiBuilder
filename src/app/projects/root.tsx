import { lazy, Suspense, useEffect, useState } from 'react'
import type { Id } from '../../core/types'
import { createWorkshop, disposeOf, WorkshopContext, type Workshop } from '../context'
import { blank } from '../desk'
import { EXAMPLES, type ExampleId } from '../examples'
import { Failure } from '../failure'
import { VERSION, type Kept } from '../keep'
import type { Shelf } from '../shelf'
import { useStore } from '../store'
import { Projects } from './projects'
import { troubleOf, type Trouble } from './trouble'
import './projects.css'

const loadApp = () => import('../app')
const App = lazy(() => loadApp().then((made) => ({ default: made.App })))

/** The last project that was open, or null when there is none. */
function lastOf(shelf: Shelf): Kept | null {
  const [last] = [...shelf.state.get().all.values()].filter(({ opened, removed }) => opened > 0 && removed === null).sort((a, b) => b.opened - a.opened)
  return last ?? null
}

/** One project, or the list of all of them in front of it. */
export function Root({ shelf }: { shelf: Shelf }) {
  const [workshop, setWorkshop] = useState<Workshop | null>(null)
  const [isListing, setIsListing] = useState(false)
  const [trouble, setTrouble] = useState<{ id: Id; is: Trouble | 'removed' } | null>(null)
  const open = workshop?.desk.state.get().id
  /** Another tab may have deleted it, or be the one of a newer app. */
  const gone = useStore(shelf.state, ({ all }) => {
    const kept = open === undefined ? undefined : all.get(open)
    return !kept ? null : kept.version > VERSION ? 'newer' : kept.removed !== null ? 'removed' : null
  })

  function show(id: Id) {
    const kept = shelf.state.get().all.get(id) ?? blank(id, id in EXAMPLES ? id as ExampleId : null, null)
    const is = troubleOf(kept)
    if (is) {
      setTrouble({ id, is })
      return setIsListing(true)
    }
    if (id !== open) {
      if (workshop) disposeOf(workshop)
      setWorkshop(createWorkshop(shelf, kept, () => setIsListing(true)))
    }
    setIsListing(false)
  }

  function drop() {
    if (workshop) disposeOf(workshop)
    setWorkshop(null)
    setIsListing(true)
  }

  useEffect(() => {
    const last = lastOf(shelf)
    if (last) show(last.id)
    else setIsListing(true)
    // A project opens at once, also when the connection is lost in the meantime.
    void loadApp().catch(() => undefined)
  }, [])

  useEffect(() => {
    if (!gone) return
    // Deleted from the list in front of it, it needs no word.
    if (!isListing && open !== undefined) setTrouble({ id: open, is: gone })
    drop()
  }, [gone])

  return (
    <>
      {workshop && (
        <WorkshopContext value={workshop}>
          <div className="open-project" inert={isListing}>
            <Failure key={open} shelf={shelf} onLeave={drop}><Suspense fallback={<p className="loading" role="status">Chargement du projet</p>}><App /></Suspense></Failure>
          </div>
        </WorkshopContext>
      )}
      {isListing && <Projects shelf={shelf} desk={workshop?.desk ?? null} trouble={trouble} onTrouble={() => setTrouble(null)} onOpen={show} />}
    </>
  )
}
