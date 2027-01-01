import { createRoot } from 'react-dom/client'
import './app.css'
import { linkIn } from '../online/address'
import { Failed } from './failure'
import { needed } from './missing'

// Safari zooms the whole page with two fingers, even over a button.
for (const name of ['gesturestart', 'gesturechange']) document.addEventListener(name, (event) => event.preventDefault())
// An address with a link or an invitation, opened where the app already is, only changes what follows its #.
addEventListener('hashchange', () => location.reload())

const page = createRoot(document.getElementById('app')!)
const link = linkIn(location.hash)
// A client loads what shows one project, and nothing else of the app.
const opening = link ? needed(() => import('./online/guest')).then(({ openGuest }) => openGuest(page, link)) : needed(() => import('./start')).then(({ start }) => start(page))
opening.catch((error: unknown) => {
  page.render(<Failed why={error} />)
  throw error
})
