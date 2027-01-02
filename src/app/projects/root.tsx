import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import type { Id, Project } from '../../core/types'
import { isAway, reasonOf } from '../../online/api'
import type { LineState } from '../../online/line'
import type { Update } from '../../online/offline/update'
import type { Online } from '../../online/online'
import type { Site } from '../../online/site'
import { keepMaps } from '../around/keeping'
import { createWorkshop, WorkshopContext, type Workshop } from '../context'
import { blank, createDesk } from '../desk'
import { EXAMPLES, type ExampleId } from '../examples'
import { Failure } from '../failure'
import { rescueOf } from '../keeping'
import { VERSION, type Kept, type SavedView } from '../keep'
import { needed } from '../missing'
import { typeset } from '../number'
import { AccountDialog } from '../online/account'
import { BringDialog } from '../online/bring'
import { NewCodes } from '../online/codes'
import { createOnlineDesk } from '../online/desk'
import { OnlineFrame } from '../online/frame'
import { SignIn } from '../online/sign-in'
import { keptHere, toBring, type Opening, type Spot } from '../opening'
import { Dialog } from '../parts/dialog'
import { Entrance } from '../reading/entrance'
import { recall, remember } from '../remembered'
import type { Shelf } from '../shelf'
import { createStore, useStore, type Store } from '../store'
import { add } from './actions'
import type { Came } from './file'
import { createBringer, isLeaving } from './bring'
import { Projects } from './projects'
import { troubleOf, troubleOfProject, TROUBLES, type Trouble } from './trouble'
import '../online/online.css'
import './projects.css'

const loadApp = () => import('../app')
const App = lazy(() => needed(loadApp).then((made) => ({ default: made.App })))

export interface RootProps {
  shelf: Shelf
  online: Online
  site: Site
  update: Update | null
  first: Opening
  /** What the address said: the code of an invitation, and what Claude asked. */
  invitation: string | null
  entrance: string | null
}

const NO_LINE: Store<Pick<LineState, 'end'>> = createStore({ end: null })

const isOpen = (workshop: Workshop | null, { where, id }: Spot) =>
  workshop !== null && workshop.desk.state.get().id === id && (workshop.line ? 'online' : 'here') === where

/** The way in, one project, or the list of all of them in front of it. */
export function Root({ shelf, online, site, update, first, invitation: invited, entrance }: RootProps) {
  const [invitation, setInvitation] = useState(invited)
  const [workshop, setWorkshop] = useState<Workshop | null>(null)
  const [isListing, setIsListing] = useState(first === 'list')
  const [isSigningIn, setIsSigningIn] = useState(first === 'sign-in')
  const [isOpening, setIsOpening] = useState(false)
  const [asked, setAsked] = useState<'account' | 'codes' | { bring: readonly Kept[] } | null>(null)
  const [query, setQuery] = useState(entrance)
  const [trouble, setTrouble] = useState<{ id: Id; is: Trouble | 'removed' } | null>(null)
  /** What went wrong on the way to the server. */
  const [problem, setProblem] = useState<{ title: string; text: string } | null>(null)
  const [bringer] = useState(() => createBringer(shelf, online))
  const turn = useRef(0)
  const current = useRef<Workshop | null>(null)
  const isIn = useStore(online.account.state, ({ me }) => me?.isSignedIn === true)
  const isTakenOut = useStore(online.state, (state) => state.isTakenOut)
  const cards = useStore(online.state, (state) => state.cards)
  const isRead = useStore(online.state, (state) => state.storage !== null)
  const open = workshop && !workshop.line ? workshop.desk.state.get().id : undefined
  /** Another tab may have deleted it, or be the one of a newer app. It may also have gone online. */
  const gone = useStore(shelf.state, ({ all }) => {
    const kept = open === undefined ? undefined : all.get(open)
    if (!kept) return null
    if (kept.version > VERSION) return 'newer'
    return kept.removed === null ? null : kept.sent ? 'online' : 'removed'
  })
  const end = useStore(workshop?.line?.state ?? NO_LINE, (state) => state.end)

  function put(next: Workshop | null) {
    current.current?.dispose()
    current.current = next
    setWorkshop(next)
    setIsListing(next === null)
  }

  const leave = () => setIsListing(true)
  const drop = () => put(null)

  function showHere(id: Id) {
    const kept = shelf.state.get().all.get(id) ?? blank(id, id in EXAMPLES ? id as ExampleId : null, null)
    const is = troubleOf(kept)
    if (is) {
      setTrouble({ id, is })
      return setIsListing(true)
    }
    put(createWorkshop({ shelf, online, leave }, createDesk(shelf, kept), null))
  }

  async function showOnline(id: Id) {
    const mine = ++turn.current
    setIsOpening(true)
    try {
      const line = await online.open(id)
      // Something else was opened in the meantime.
      if (mine !== turn.current) return line.dispose()
      const { project } = line.state.get()
      const is = troubleOfProject(project)
      if (is) {
        line.dispose()
        setProblem({ title: String(project.name), text: is === 'newer' ? TROUBLES.newer : `${TROUBLES.damaged} Dans la liste, vous pouvez annuler sa dernière étape.` })
        return setIsListing(true)
      }
      put(createWorkshop({ shelf, online, leave }, createOnlineDesk(line), line))
      remember('last', { id, at: Date.now() })
    } catch (error) {
      setProblem({ title: "Ce projet ne s'ouvre pas", text: reasonOf(error) })
      setIsListing(true)
    } finally {
      if (mine === turn.current) setIsOpening(false)
    }
  }

  function show(spot: Spot) {
    if (isOpen(workshop, spot)) return setIsListing(false)
    if (spot.where === 'online') return void showOnline(spot.id)
    turn.current++
    setIsOpening(false)
    showHere(spot.id)
  }

  /** Whatever happens on the way, nothing that was made is lost: it then stays on this device. `came`: what its file brought beside it. */
  async function make(project: Project, views: SavedView[], where: Spot['where'], copied?: number, { maps, note }: Came = {}) {
    const here = async () => {
      const id = add(shelf, project, views, copied)
      await keepMaps(id, project, maps, null)
      return id
    }
    const told = () => { if (note) setProblem({ title: project.name, text: note }) }
    if (where === 'here') {
      showHere(await here())
      return told()
    }
    setIsOpening(true)
    const as = crypto.randomUUID()
    try {
      await online.bring({ ...project, id: as }, views)
    } catch (error) {
      setIsOpening(false)
      setProblem({ title: 'Gardé sur cet appareil', text: `${reasonOf(error)} Le projet est sur cet appareil. Vous pourrez le mettre en ligne depuis la liste.${note ? ` ${note}` : ''}` })
      const id = await here()
      if (isAway(error)) bringer.noteSent(id, as)
      return showHere(id)
    }
    await keepMaps(as, project, maps, online)
    await showOnline(as)
    told()
  }

  function signedIn(isNewDevice: boolean) {
    setIsSigningIn(false)
    // It serves once.
    setInvitation(null)
    if (!workshop) setIsListing(true)
    if (areCodesDue()) return setAsked('codes')
    const able = toBring([...shelf.state.get().all.values()].filter((kept) => !isLeaving(kept, online.state.get().cards)), isNewDevice ? [] : recall('staying') ?? [])
    if (able.length === 0 || query) return
    remember('staying', able.map(({ id }) => id))
    setAsked({ bring: able })
  }

  /** Nobody said that the last ones were kept: the page closed too early, or the connection was lost while they came. */
  const areCodesDue = () => recall('codes') !== null && !online.connection.state.get().isLost

  function leaveAccount() {
    setAsked(null)
    if (online.account.state.get().me?.isSignedIn) return
    // Nothing of the account stays on this device, nor on its screen.
    remember('last', null)
    void bringer.forget().catch(() => undefined)
    if (workshop?.line || site === 'main') drop()
    if (site !== 'main') return
    setIsListing(false)
    setIsSigningIn(true)
  }

  useEffect(() => {
    if (typeof first === 'object') show(first)
    if (isIn && areCodesDue()) setAsked('codes')
    // A project opens at once, also when the connection is lost in the meantime.
    void loadApp().catch(() => undefined)
  }, [])

  useEffect(() => {
    if (!gone) return
    // Deleted from the list in front of it, it needs no word.
    if (!isListing && open !== undefined && gone !== 'online') setTrouble({ id: open, is: gone })
    drop()
  }, [gone])

  useEffect(() => {
    if (!isTakenOut) return
    leaveAccount()
    const { lost } = online.state.get()
    const gone = lost === 0 ? '' : lost === 1 ? " Un changement fait ici n'était pas encore en ligne : il est perdu." : ` ${lost} changements faits ici n'étaient pas encore en ligne : ils sont perdus.`
    setProblem({ title: 'Connexion fermée', text: `La connexion de cet appareil a été fermée depuis un autre. Les copies de vos projets en ligne ne sont plus ici.${gone} Les projets gardés seulement sur cet appareil y sont toujours.` })
  }, [isTakenOut])

  // Once the server has said what is there.
  useEffect(() => { if (isIn && isRead) void bringer.settle(open) }, [isIn, cards, isRead])

  // Behind the list, a project that was deleted makes room without a word. In front, the frame says it.
  useEffect(() => { if (isListing && end === 'gone') drop() }, [isListing, end])

  return (
    <OnlineFrame online={online} update={update} line={workshop?.line ?? null} isBehind={isListing || isSigningIn} onSignIn={() => setIsSigningIn(true)}>
      {workshop && (
        <WorkshopContext value={workshop}>
          <div className="open-project" inert={isListing || isSigningIn}>
            <Failure key={`${workshop.line ? 'online' : 'here'} ${workshop.desk.state.get().id}`} rescue={() => rescueOf(shelf)} onLeave={drop}><Suspense fallback={<p className="loading" role="status">Chargement du projet</p>}><App /></Suspense></Failure>
          </div>
        </WorkshopContext>
      )}
      {isListing && !isSigningIn && (
        <Projects
          shelf={shelf} desk={workshop?.line ? null : workshop?.desk ?? null} online={online} site={site} trouble={trouble} onTrouble={() => setTrouble(null)}
          onOpen={show} onMake={(...made) => void make(...made)} onBring={(kept) => setAsked({ bring: [kept] })}
          onSignIn={() => setIsSigningIn(true)} onAccount={() => setAsked('account')}
        />
      )}
      {isOpening && <p className="loading is-late is-opening" role="status">Chargement du projet</p>}
      {isSigningIn && (
        <SignIn
          online={online} invitation={invitation} here={workshop || isListing ? null : keptHere(shelf.state.get().all.values()).length}
          onDone={signedIn} onClose={() => { setIsSigningIn(false); if (!workshop) setIsListing(true) }}
        />
      )}
      {asked === 'account' && <AccountDialog online={online} onClose={leaveAccount} />}
      {asked === 'codes' && (
        <NewCodes
          online={online} title="Vos codes de secours" no="Plus tard" onNo={() => setAsked(null)} onClose={() => setAsked(null)}
          why="Ceux qui ont été faits sur cet appareil n'ont peut-être pas été gardés, et ne peuvent plus être montrés. Ils ouvrent votre compte si vous perdez vos appareils."
        />
      )}
      {asked !== null && typeof asked === 'object' && <BringDialog bring={bringer.bring} projects={asked.bring} onClose={() => setAsked(null)} />}
      {query && isIn && !isSigningIn && (
        <Entrance query={query} ask={(what, order) => online.account.confirmed(() => online.client.ask(what, order as never))} onClose={() => setQuery(null)} />
      )}
      {problem && (
        <Dialog title={problem.title} onClose={() => setProblem(null)}>
          <p role="alert">{typeset(problem.text)}</p>
          <div className="dialog-buttons"><button type="button" className="button is-main" onClick={() => setProblem(null)}>Fermer</button></div>
        </Dialog>
      )}
    </OnlineFrame>
  )
}
