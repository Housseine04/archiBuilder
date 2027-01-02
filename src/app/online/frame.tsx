import { createContext, use, useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Line } from '../../online/line'
import type { Update } from '../../online/offline/update'
import type { Online } from '../../online/online'
import { typeset } from '../number'
import { createStore, useStore, type Store } from '../store'
import { Refused } from './refused'

interface OnlineFrameProps {
  online: Online
  /** Null where the app is not kept on the device. */
  update: Update | null
  /** The online project that is open, or null. */
  line: Line | null
  /** The list is over it: what happens to that project alone can wait. */
  isBehind: boolean
  onSignIn(): void
  children: ReactNode
}

const NO_UPDATE: Store<{ isReady: boolean }> = createStore({ isReady: false })

const LinesPlace = createContext<(place: HTMLElement | null) => void>(() => undefined)

/** Where the lines go while a screen covers the whole app: under it, nobody would see them or touch them. */
export function LinesHere() {
  return <div className="online-lines-here" ref={use(LinesPlace)} />
}

/** The app, and at its foot one line for each thing that the architect must know now. The app keeps its size: what is being drawn does not move. */
export function OnlineFrame({ online, update, line, isBehind, onSignIn, children }: OnlineFrameProps) {
  const isReady = useStore(update?.state ?? NO_UPDATE, (state) => state.isReady)
  const isLost = useStore(online.connection.state, (state) => state.isLost)
  const isOutdated = useStore(online.state, (state) => state.isOutdated)
  const [isLate, setIsLate] = useState(false)
  const [isPutOff, setIsPutOff] = useState(false)
  const [place, setPlace] = useState<HTMLElement | null>(null)
  // The server asks for the newer version: it is fetched at once, and offered until it is taken.
  useEffect(() => { if (isOutdated) update?.look() }, [isOutdated, update])
  const lines = (
    <div className="online-lines">
      {line && <LineLines online={online} line={line} isBehind={isBehind} canUpdate={update !== null} onSignIn={onSignIn} />}
      {isReady && (isOutdated || !isPutOff) && !isLost && (
        <p role="status">
          <span>{isLate ? "Un changement n'a pas encore pu être gardé. Réessayez dans un instant." : 'Nouvelle version prête'}</span>
          <button type="button" onClick={() => { setIsLate(false); void update!.take().catch(() => setIsLate(true)) }}>Recharger</button>
          {!isOutdated && <button type="button" onClick={() => setIsPutOff(true)}>Plus tard</button>}
        </p>
      )}
    </div>
  )
  return (
    <LinesPlace value={setPlace}>
      <div className="online-frame">
        <div className="online-content">{children}</div>
        {place ? createPortal(lines, place) : lines}
      </div>
    </LinesPlace>
  )
}

/** What happens to the open project on its way to the server. `canUpdate`: the app is kept on this device, and a newer version comes by the line of the frame. */
function LineLines({ online, line, isBehind, canUpdate, onSignIn }: { online: Online; line: Line; isBehind: boolean; canUpdate: boolean; onSignIn(): void }) {
  const isLost = useStore(online.connection.state, (state) => state.isLost)
  const { end, waiting, unkept, refused, notice } = useStore(line.state, (state) => state)
  const [isShown, setIsShown] = useState(false)
  return (
    <>
      {!isBehind && end === 'gone' && <p role="alert"><span>{`Ce projet a été supprimé sur un autre appareil. Il ne peut plus être changé.${waiting > 0 ? ' Des changements faits ici ne sont pas encore en ligne : ils partiront si vous le reprenez.' : ''}`}</span></p>}
      {!isBehind && end === 'signed-out' && <p role="alert"><span>Vous êtes déconnecté. Ce projet peut être regardé, pas changé.</span><button type="button" onClick={onSignIn}>Se connecter</button></p>}
      {!isBehind && end === 'outdated' && (
        <p role="alert">
          <span>{outdatedText(waiting)}</span>
          {!canUpdate && <button type="button" onClick={() => location.reload()}>Recharger la page</button>}
        </p>
      )}
      {!isBehind && !end && isLost && <p role="status"><span>{typeset(`Pas de connexion. Ce projet peut être regardé, pas changé.${leftText(waiting, unkept)}`)}</span></p>}
      {notice && <p role="status"><span>{notice}</span><button type="button" onClick={line.understood}>Compris</button></p>}
      {refused.length > 0 && (
        <p role="alert" className="is-refused">
          <span>{refused.length === 1 ? "Un changement n'a pas été accepté." : `${refused.length} changements n'ont pas été acceptés.`}</span>
          <button type="button" onClick={() => setIsShown(true)}>Voir</button>
        </p>
      )}
      {isShown && refused.length > 0 && <Refused line={line} isLost={isLost} onClose={() => setIsShown(false)} />}
    </>
  )
}

/** On a page that the server finds too old: what was changed before it said so leaves with the newer version. */
export function outdatedText(waiting: number): string {
  const kept = waiting === 0 ? '' : waiting === 1 ? ' Votre dernier changement partira avec elle.' : ` Vos ${waiting} derniers changements partiront avec elle.`
  return `Ce projet demande la nouvelle version d'archiBuilder. Il peut être regardé, pas changé.${kept}`
}

/** What becomes of the changes that have not left yet. */
export function leftText(waiting: number, unkept: number): string {
  if (waiting === 0) return ''
  const isOne = waiting === 1
  if (unkept > 0) return ` ${isOne ? "Votre dernier changement n'est pas gardé" : `Vos ${waiting} derniers changements ne sont pas tous gardés`} sur cet appareil : laissez cette page ouverte jusqu'à son retour.`
  return isOne ? ' Votre dernier changement partira à son retour.' : ` Vos ${waiting} derniers changements partiront à son retour.`
}
