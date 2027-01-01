import { useEffect, useState } from 'react'
import type { Id, Project, Sheet } from '../../core/types'
import { findingsOf, tokensOf } from '../../reading'
import type { SheetState, Work } from '../../reading/exchange'
import { typeset } from '../number'
import { useTask } from '../online/use-task'
import { Dialog } from '../parts/dialog'
import { Icon } from '../parts/icons'
import type { Drawer } from '../sheets/drawer'
import { useStore } from '../store'
import { ClaudeSetup } from './claude-setup'
import { CopyLine } from './copy-line'
import { cutSheet } from './cutting'
import type { Readings } from './home'
import { desktopAddress, isComputer, NEW_ADDRESS } from './links'
import { PasteDialog } from './paste-dialog'
import { PasteScene } from './scenes'
import './reading.css'

interface ReadDialogProps {
  project: Project
  drawer: Drawer
  readings: Readings
  /** Shows what was read on a sheet. */
  onReview(sheet: Id): void
  onClose(): void
}

type Shown =
  | { is: 'choice' }
  | { is: 'setup' }
  | { is: 'paste'; sheet: Sheet }
  | { is: 'preparing'; done: number; count: number }
  | { is: 'line'; work: Work; sheets: Id[] }

/** How often the app asks whether Claude read something more, in milliseconds. */
const LOOK_EVERY = 4_000

/** « Lire avec Claude »: what is left to read, what it will use, and the line to give to Claude. */
export function ReadDialog({ project, drawer, readings, onReview, onClose }: ReadDialogProps) {
  const states = useStore(readings.state, (one) => one.sheets)
  const account = useStore(readings.state, (one) => one.account)
  const [shown, setShown] = useState<Shown>({ is: 'choice' })
  /** What the architect changed in the choice: every sheet that is not read yet, and none of the others. */
  const [changed, setChanged] = useState<ReadonlySet<Id>>(new Set())
  const { run, refusal, isBusy } = useTask()
  const sheets = Object.values(project.sheets).filter(({ size }) => size).sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }))
  const isRead = (id: Id) => states?.get(id)?.reading != null
  const isChosen = (id: Id) => isRead(id) === changed.has(id)
  const change = (id: Id) => setChanged((before) => { const next = new Set(before); if (!next.delete(id)) next.add(id); return next })
  const chosen = sheets.filter(({ id }) => isChosen(id))
  const { claude } = readings.home
  const isConnected = (account?.connections.length ?? 0) > 0

  useEffect(() => { void run(readings.refresh) }, [])
  useEffect(() => {
    if (shown.is !== 'line') return
    const timer = setInterval(() => { if (document.visibilityState === 'visible') void readings.refresh().catch(() => undefined) }, LOOK_EVERY)
    return () => clearInterval(timer)
  }, [shown.is])

  async function prepare() {
    for (const [done, sheet] of chosen.entries()) {
      setShown({ is: 'preparing', done, count: chosen.length })
      const file = await drawer.open(sheet)
      if (!file) throw new Error(`L'image de « ${sheet.name} » n'est pas sur cet appareil. Décochez-la, ou ouvrez le projet sur l'appareil qui l'a.`)
      const { parts, pictures } = await cutSheet(file.straight)
      await readings.home.prepare(sheet.id, parts)
      for (const [n, picture] of pictures.entries()) await readings.home.send(sheet.id, n, picture)
    }
    const ids = chosen.map(({ id }) => id)
    const work = await claude!.start(ids)
    await readings.refresh()
    setChanged(new Set())
    setShown({ is: 'line', work, sheets: ids })
  }

  if (shown.is === 'setup') return <ClaudeSetup readings={readings} onClose={() => setShown({ is: 'choice' })} />
  if (shown.is === 'paste') {
    return <PasteDialog sheet={shown.sheet} drawer={drawer} readings={readings} onDone={() => onReview(shown.sheet.id)} onClose={() => setShown({ is: 'choice' })} />
  }
  if (shown.is === 'preparing') {
    return (
      <Dialog title="Préparation des feuilles">
        <p role="status">{`Feuille ${shown.done + 1} sur ${shown.count}`}</p>
        <progress className="progress" aria-label="Préparation" max={shown.count} value={shown.done} />
      </Dialog>
    )
  }
  if (shown.is === 'line') {
    const { work, sheets: asked } = shown
    const count = asked.filter(isRead).length
    return (
      <Dialog title={count === asked.length ? 'Claude a tout lu' : 'Donnez cette ligne à Claude'} isWide onClose={onClose}>
        {count < asked.length && (
          <div className="claude-two">
            <div>
              <CopyLine text={work.line} action="Copier la ligne">
                <a className="button" href={NEW_ADDRESS} target="_blank" rel="noreferrer">Ouvrir Claude</a>
                {isComputer() && <a className="link" href={desktopAddress(work.line)}>App Claude, ligne déjà écrite</a>}
              </CopyLine>
              <p className="note is-quiet">{costOf(asked.flatMap((id) => states?.get(id) ?? []))}</p>
            </div>
            <figure><PasteScene /><figcaption>{typeset('Dans une nouvelle conversation : collez, puis envoyez.')}</figcaption></figure>
          </div>
        )}
        <ul className="rows claude-sheets" aria-live="polite">
          {asked.map((id) => <Row key={id} project={project} sheet={project.sheets[id]!} isRead={isRead(id)} onReview={onReview} />)}
        </ul>
        {count < asked.length && <p className="note is-quiet">{typeset('Vous pouvez fermer cette fenêtre : chaque feuille lue entre dans le projet. Si Claude s\'arrête, redonnez-lui la même ligne plus tard, il reprend où il en était.')}</p>}
        <div className="dialog-buttons"><button type="button" className="button" onClick={onClose}>Fermer</button></div>
      </Dialog>
    )
  }

  return (
    <Dialog title="Lire avec Claude" isWide onClose={onClose}>
      {sheets.length === 0 && <p>Ajoutez d'abord une feuille au projet.</p>}
      {sheets.length > 0 && <p>{typeset('Claude relève les cotes, les murs et les ouvertures de vos feuilles. Rien n\'est accepté sans vous.')}</p>}
      <ul className="rows claude-sheets">
        {sheets.map((sheet) => (isRead(sheet.id) && !isChosen(sheet.id)
          ? <Row key={sheet.id} project={project} sheet={sheet} isRead onReview={onReview} onAgain={() => (claude && isConnected ? change(sheet.id) : setShown({ is: 'paste', sheet }))} />
          : (
            <li key={sheet.id}>
              {claude && isConnected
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
      {claude && isConnected && chosen.length > 0 && <p className="note is-quiet">{typeset(`${chosen.length === 1 ? '1 feuille' : `${chosen.length} feuilles`} à lire, 6 images au plus pour chacune. Votre forfait Claude peut s'arrêter en route : ce qui est lu reste.`)}</p>}
      <div className="dialog-buttons">
        {claude && isConnected && <button type="button" className="link claude-account" onClick={() => setShown({ is: 'setup' })}>Compte Claude</button>}
        <button type="button" className="button" onClick={onClose}>Fermer</button>
        {claude && isConnected && <button type="button" className="button is-main" disabled={chosen.length === 0 || isBusy} onClick={() => void run(prepare).then((isDone) => { if (!isDone) setShown({ is: 'choice' }) })}>Préparer la lecture</button>}
      </div>
    </Dialog>
  )
}

/** A sheet that was given to Claude: read, with what is left to check, or not yet. */
function Row({ project, sheet, isRead, onReview, onAgain }: { project: Project; sheet: Sheet; isRead: boolean; onReview(sheet: Id): void; onAgain?(): void }) {
  const count = isRead ? findingsOf(project, sheet.id).length : 0
  return (
    <li>
      <button type="button" disabled={!isRead} onClick={() => onReview(sheet.id)}>
        <span>{sheet.name}</span>
        <span className="figure claude-go">{!isRead ? 'En attente' : count === 0 ? 'Vérifiée' : `${count} à vérifier`}{isRead && <Icon name="next" />}</span>
      </button>
      {onAgain && <button type="button" className="link claude-again" aria-label={`Relire ${sheet.name}`} onClick={onAgain}>Relire</button>}
    </li>
  )
}

function costOf(states: readonly SheetState[]): string {
  const parts = states.filter(({ reading }) => !reading).flatMap((state) => state.parts)
  const tokens = Math.ceil(parts.reduce((sum, part) => sum + tokensOf(part), 0) / 1000)
  return `${parts.length === 1 ? '1 image' : `${parts.length} images`}, environ ${tokens}\u202f000 jetons de votre forfait Claude.`
}
