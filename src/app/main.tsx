import { createRoot } from 'react-dom/client'
import './app.css'
import { openDatabase } from './database'
import { Failed, Failure } from './failure'
import { placeOf } from './keep'
import { holdPage } from './keeping'
import { Root } from './projects/root'
import { createShelf, readAll } from './shelf'

// Safari zooms the whole page with two fingers, even over a button.
for (const name of ['gesturestart', 'gesturechange']) document.addEventListener(name, (event) => event.preventDefault())

const root = createRoot(document.getElementById('app')!)
const place = placeOf(openDatabase(() => root.render(<div className="loading" role="status"><p>Fermez les autres onglets d'archiBuilder pour continuer.</p></div>)))
try {
  // Safari can lose the storage once and find it again. What could not be read is never written over.
  const shelf = createShelf(place, await readAll(place).catch(() => readAll(place)).catch(() => null))
  holdPage(shelf)
  root.render(<Failure shelf={shelf}><Root shelf={shelf} /></Failure>)
} catch (error) {
  root.render(<Failed />)
  throw error
}
