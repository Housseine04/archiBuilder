import { useState, type ReactNode } from 'react'
import type { Line } from '../../online/line'
import type { Update } from '../../online/offline/update'
import type { Online } from '../../online/online'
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

/** The app, and above it one line for each thing that the architect must know now. It pushes the app down and covers nothing. */
export function OnlineFrame({ online, update, line, isBehind, onSignIn, children }: OnlineFrameProps) {
  const isReady = useStore(update?.state ?? NO_UPDATE, (state) => state.isReady)
  const isLost = useStore(online.connection.state, (state) => state.isLost)
  const [isLate, setIsLate] = useState(false)
  const [isPutOff, setIsPutOff] = useState(false)
  return (
    <div className="online-frame">
      <div className="online-lines">
        {line && <LineLines online={online} line={line} isBehind={isBehind} onSignIn={onSignIn} />}
        {isReady && !isPutOff && !isLost && (
          <p role="status">
            <span>{isLate ? "Un changement n'a pas encore pu être gardé. Réessayez dans un instant." : 'Nouvelle version prête'}</span>
            <button type="button" onClick={() => { setIsLate(false); void update!.take().catch(() => setIsLate(true)) }}>Recharger</button>
            <button type="button" onClick={() => setIsPutOff(true)}>Plus tard</button>
          </p>
        )}
      </div>
      <div className="online-content">{children}</div>
    </div>
  )
}

/** What happens to the open project on its way to the server. */
function LineLines({ online, line, isBehind, onSignIn }: { online: Online; line: Line; isBehind: boolean; onSignIn(): void }) {
  const isLost = useStore(online.connection.state, (state) => state.isLost)
  const { end, waiting, refused, notice } = useStore(line.state, (state) => state)
  const [isShown, setIsShown] = useState(false)
  const left = waiting === 1 ? ' Votre dernier changement partira à son retour.' : waiting > 1 ? ` Vos ${waiting} derniers changements partiront à son retour.` : ''
  return (
    <>
      {!isBehind && end === 'gone' && <p role="alert"><span>Ce projet a été supprimé sur un autre appareil. Il ne peut plus être changé.</span></p>}
      {!isBehind && end === 'signed-out' && <p role="alert"><span>Vous êtes déconnecté. Ce projet peut être regardé, pas changé.</span><button type="button" onClick={onSignIn}>Se connecter</button></p>}
      {!isBehind && !end && isLost && <p role="status"><span>{`Pas de connexion. Ce projet peut être regardé, pas changé.${left}`}</span></p>}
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
