import type { Root as Page } from 'react-dom/client'
import { invitationIn } from '../online/address'
import { startUpdates } from '../online/offline/update'
import { startOnline } from '../online/browser'
import type { Online } from '../online/online'
import { askSite, siteAfter, type Site } from '../online/site'
import { openDatabase } from './database'
import { Failure } from './failure'
import { placeOf, type Place } from './keep'
import { holdPage, rescueOf } from './keeping'
import { openingOf } from './opening'
import { PARTS } from './part-list'
import { isLeaving } from './projects/bring'
import { Root } from './projects/root'
import { entranceIn } from './reading/entrance'
import { recall, remember } from './remembered'
import { createShelf, readAll } from './shelf'

/** Opens the app of the architect. */
export async function start(page: Page): Promise<void> {
  const [invitation, entrance] = [invitationIn(location.hash), entranceIn(location.hash)]
  // These words open doors: they do not stay in the address, nor in the history of the browser.
  if (location.hash) history.replaceState(null, '', location.pathname + location.search)
  const place = withParts(placeOf(openDatabase(() => page.render(<div className="loading" role="status"><p>Fermez les autres onglets d'archiBuilder pour continuer.</p></div>))))
  page.render(<p className="loading is-late" role="status">Ouverture</p>)
  const online = startOnline()
  // Safari can lose the storage once and find it again. What could not be read is never written over.
  const reading = readAll(place).catch(() => readAll(place)).catch(() => null)
  const site = await findSite()
  if (site !== 'alone') await known(online)
  const kept = createShelf(place, await reading, recall('opening'))
  const shelf = site === 'alone' ? kept : online.library.follow(kept)
  holdPage(shelf)
  remember('opening', Date.now())
  const update = startUpdates(() => Promise.all([shelf.settle(), online.settle()]))
  const isSignedIn = online.account.state.get().me?.isSignedIn === true
  const first = openingOf({ site, isSignedIn, isAskedIn: invitation !== null || (entrance !== null && !isSignedIn), all: [...shelf.state.get().all.values()].filter((kept) => !isSignedIn || !isLeaving(kept, online.state.get().cards)), last: recall('last') })
  page.render(<Failure rescue={() => rescueOf(shelf)}><Root {...{ shelf, online, site, update, first, invitation, entrance }} /></Failure>)
}

/** What the address is, from what this device knows when it does: the app then opens without waiting for an answer, also without a connection. */
async function findSite(): Promise<Site> {
  const before = recall('site')
  const asking = askSite((address, init) => fetch(address, init)).then((answered) => {
    const site = siteAfter(answered, before)
    if (answered) remember('site', site)
    return site
  })
  return before === null || before === 'alone' ? asking : before
}

/** Done as soon as this device knows who is signed in. The server is asked meanwhile. */
const known = ({ account, refresh }: Online) => new Promise<void>((resolve) => {
  const off = account.state.subscribe(() => {
    off()
    resolve()
  })
  void refresh().then(resolve)
})

/** What the parts keep of a project goes with it. */
const withParts = (place: Place): Place => ({
  ...place,
  async remove(id) {
    await place.remove(id)
    for (const { keeping } of PARTS) await keeping?.erased?.(id)
  },
})
