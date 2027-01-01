import { useEffect, useState } from 'react'
import type { Id, Sheet } from '../../core/types'
import { find } from '../../core/values'
import { tokensOf } from '../../reading'
import type { SheetState } from '../../reading/exchange'
import { useDesk } from '../context'
import { typeset } from '../number'
import { useTask } from '../online/use-task'
import { Dialog } from '../parts/dialog'
import { Icon } from '../parts/icons'
import { useSheetsSide } from '../sheets/own'
import { useStore } from '../store'
import { ClaudeSetup } from './claude-setup'
import { CopyLine } from './copy-line'
import { useAccount } from './gate'
import { desktopAddress, isComputer, NEW_ADDRESS } from './links'
import { useClaude, useReview } from './own'
import { PasteDialog } from './paste-dialog'
import { prepareSheet } from './prepare'
import { PasteScene } from './scenes'
import { SheetRow } from './sheet-row'
import './reading.css'

interface ReadDialogProps {
  /** The sheet that it is opened from: the others stay aside. */
  sheet?: Id
  onClose(): void
}

type Shown =
  | { is: 'choice' | 'line' | 'setup' }
  | { is: 'paste'; sheet: Sheet }
  | { is: 'preparing'; done: number; count: number }

/** How often the app asks whether Claude read something more, in milliseconds. */
const LOOK_EVERY = 4_000

/** « Lire avec Claude »: what is left to read, what it will use, and the line to give to Claude. */
export function ReadDialog({ sheet: first, onClose }: ReadDialogProps) {
  const { readings, given } = useClaude()
  const { gate, home: { claude } } = readings
  const { drawer } = useSheetsSide()
  const review = useReview()
  const project = useDesk((state) => state.project)
  const states = useStore(readings.state, (one) => one.sheets)
  const account = useAccount(gate)
  const { work, sheets: asked } = useStore(given, (one) => one)
  const { run, refusal, isBusy } = useTask()
  const isRead = (id: Id) => states?.get(id)?.reading != null
  const [shown, setShown] = useState<Shown>(() => {
    if (first !== undefined && !claude) return { is: 'paste', sheet: project.sheets[first]! }
    // The line that Claude has not finished with is shown again.
    const isGoing = work !== null && work.ends > Date.now() && asked.some((id) => find(project.sheets, id) && !isRead(id))
    return { is: isGoing && (first === undefined || asked.includes(first)) ? 'line' : 'choice' }
  })
  /** Null as long as the architect changed nothing: every sheet that is not read yet, and none of the others. */
  const [picked, setPicked] = useState<ReadonlySet<Id> | null>(first === undefined ? null : new Set([first]))
  const sheets = Object.values(project.sheets).filter(({ size }) => size).sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }))
  const isChosen = (id: Id) => (picked ? picked.has(id) : !isRead(id))
  const chosen = sheets.filter(({ id }) => isChosen(id))
  const change = (id: Id) => setPicked(new Set(isChosen(id) ? chosen.flatMap((one) => (one.id === id ? [] : [one.id])) : [...chosen.map((one) => one.id), id]))
  const isConnected = (account?.connections.length ?? 0) > 0

  useEffect(() => { void run(() => Promise.all([readings.refresh(), gate?.refresh()])) }, [])
  useEffect(() => {
    if (shown.is !== 'line') return
    const timer = setInterval(() => { if (document.visibilityState === 'visible') void readings.refresh().catch(() => undefined) }, LOOK_EVERY)
    return () => clearInterval(timer)
  }, [shown.is])

  async function prepare() {
    for (const [done, sheet] of chosen.entries()) {
      setShown({ is: 'preparing', done, count: chosen.length })
      await prepareSheet(sheet, drawer, readings.home)
    }
    const ids = chosen.map(({ id }) => id)
    given.set({ work: await claude!.start(ids), sheets: ids })
    await readings.refresh()
    setPicked(null)
    setShown({ is: 'line' })
  }

  function onReview(sheet: Id) {
    review(sheet)
    onClose()
  }

  if (shown.is === 'setup') return <ClaudeSetup gate={gate!} onClose={() => setShown({ is: 'choice' })} />
  if (shown.is === 'paste') {
    return <PasteDialog project={project} sheet={shown.sheet} drawer={drawer} readings={readings} onDone={() => onReview(shown.sheet.id)} onClose={() => setShown({ is: 'choice' })} />
  }
  if (shown.is === 'preparing') {
    return (
      <Dialog title="Préparation des feuilles">
        <p role="status">{`Feuille ${shown.done + 1} sur ${shown.count}`}</p>
        <progress className="progress" aria-label="Préparation" max={shown.count} value={shown.done} />
      </Dialog>
    )
  }
  if (shown.is === 'line' && work) {
    const there = asked.flatMap((id) => find(project.sheets, id) ?? [])
    const isDone = there.every(({ id }) => isRead(id))
    return (
      <Dialog title={isDone ? 'Claude a tout lu' : 'Donnez cette ligne à Claude'} isWide onClose={onClose}>
        {!isDone && (
          <div className="claude-two">
            <div>
              <CopyLine text={work.line} action="Copier la ligne">
                <a className="button" href={NEW_ADDRESS} target="_blank" rel="noreferrer">Ouvrir Claude</a>
                {isComputer() && <a className="link" href={desktopAddress(work.line)}>App Claude, ligne déjà écrite</a>}
              </CopyLine>
              <p className="note is-quiet">{costOf(there.flatMap(({ id }) => states?.get(id) ?? []))}</p>
            </div>
            <figure><PasteScene /><figcaption>{typeset('Dans une nouvelle conversation : collez, puis envoyez.')}</figcaption></figure>
          </div>
        )}
        <ul className="rows claude-sheets" aria-live="polite">
          {there.map((sheet) => <SheetRow key={sheet.id} project={project} sheet={sheet} isRead={isRead(sheet.id)} onReview={onReview} />)}
        </ul>
        {!isDone && <p className="note is-quiet">{typeset('Vous pouvez fermer cette fenêtre : chaque feuille lue entre dans le projet. Si Claude s\'arrête, redonnez-lui la même ligne plus tard : il reprend aux feuilles qui restent.')}</p>}
        <div className="dialog-buttons">
          <button type="button" className="link claude-account" onClick={() => setShown({ is: 'choice' })}>Autres feuilles</button>
          <button type="button" className="button" onClick={onClose}>Fermer</button>
        </div>
      </Dialog>
    )
  }

  const isWaiting = claude !== null && !account && !refusal
  return (
    <Dialog title="Lire avec Claude" isWide onClose={onClose}>
      {sheets.length === 0 && <p>Ajoutez d'abord une feuille au projet.</p>}
      {sheets.length > 0 && <p>{typeset('Claude relève les cotes, les murs et les ouvertures de vos feuilles. Rien n\'est accepté sans vous.')}</p>}
      {isWaiting && <p role="status">Chargement</p>}
      <ul className="rows claude-sheets" hidden={isWaiting}>
        {sheets.map((sheet) => (isRead(sheet.id) && !isChosen(sheet.id)
          ? <SheetRow key={sheet.id} project={project} sheet={sheet} isRead onReview={onReview} onAgain={() => (isConnected ? change(sheet.id) : setShown({ is: 'paste', sheet }))} />
          : (
            <li key={sheet.id}>
              {isConnected
                ? (
                  <label>
                    <input type="checkbox" checked={isChosen(sheet.id)} onChange={() => change(sheet.id)} />
                    <span>{sheet.name}</span><span className="figure">{isRead(sheet.id) ? 'À relire' : 'À lire'}</span>
                  </label>
                )
                : <button type="button" onClick={() => setShown({ is: 'paste', sheet })}><span>{sheet.name}</span><span className="figure claude-go">Lire<Icon name="next" /></span></button>}
            </li>
          )))}
      </ul>
      {refusal}
      {claude && !isConnected && account && (
        <div className="claude-join">
          <p>{typeset('Reliez votre compte Claude une fois : une seule ligne à coller suffira ensuite pour toutes les feuilles.')}</p>
          <button type="button" className="button is-main" onClick={() => setShown({ is: 'setup' })}>Relier Claude</button>
        </div>
      )}
      {!claude && sheets.length > 0 && <p className="note is-quiet">{typeset('Ce projet est seulement sur cet appareil : chaque feuille se copie et se colle à la main. En ligne, une seule ligne suffit pour toutes.')}</p>}
      {isConnected && chosen.length > 0 && <p className="note is-quiet">{typeset(`${chosen.length === 1 ? '1 feuille' : `${chosen.length} feuilles`} à lire, 6 images au plus pour chacune. Votre forfait Claude peut s'arrêter en route : ce qui est lu reste.`)}</p>}
      <div className="dialog-buttons">
        {isConnected && <button type="button" className="link claude-account" onClick={() => setShown({ is: 'setup' })}>Compte Claude</button>}
        <button type="button" className="button" onClick={onClose}>Fermer</button>
        {isConnected && <button type="button" className="button is-main" disabled={chosen.length === 0 || isBusy} onClick={() => void run(prepare).then((isDone) => { if (!isDone) setShown({ is: 'choice' }) })}>Préparer la lecture</button>}
      </div>
    </Dialog>
  )
}

function costOf(states: readonly SheetState[]): string {
  const parts = states.filter(({ reading }) => !reading).flatMap((state) => state.parts)
  const tokens = Math.ceil(parts.reduce((sum, part) => sum + tokensOf(part), 0) / 1000)
  return `${parts.length === 1 ? '1 image' : `${parts.length} images`}, environ ${tokens}\u202f000 jetons de votre forfait Claude.`
}
