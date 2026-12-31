import { createRoot } from 'react-dom/client'
import { App } from './app'
import './app.css'
import { WorkshopContext } from './context'
import { createDesk } from './desk'
import { Failed, Failure } from './failure'
import { createKeeper } from './keep'
import { createStage } from './stage'

// Safari zooms the whole page with two fingers, even over a button.
for (const name of ['gesturestart', 'gesturechange']) document.addEventListener(name, (event) => event.preventDefault())

const root = createRoot(document.getElementById('app')!)
const keeper = createKeeper()
try {
  // Safari can lose the storage once and find it again.
  const kept = await keeper.all().catch(keeper.all).catch(() => null)
  // What could not be read is never written over: the app works, and says at the first change that it keeps nothing.
  const desk = createDesk(kept ? keeper : { ...keeper, write: () => Promise.reject(new Error('Storage was not read')), onChange: () => undefined }, kept ?? [])
  const stage = createStage(desk)
  root.render(<WorkshopContext value={{ desk, stage }}><Failure onReset={keeper.clear}><App /></Failure></WorkshopContext>)
} catch (error) {
  root.render(<Failed onReset={keeper.clear} />)
  throw error
}
