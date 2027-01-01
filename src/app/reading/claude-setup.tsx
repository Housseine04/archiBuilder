import { useEffect, useState } from 'react'
import type { ClaudeAccount, Connection } from '../../reading/exchange'
import { typeset } from '../number'
import { useTask } from '../online/use-task'
import { onDay } from '../online/when'
import { Dialog } from '../parts/dialog'
import { useStore } from '../store'
import type { Readings } from './home'
import { addAddress, TOOLS_ADDRESS } from './links'
import { AddScene, AllowScene, ToolsScene } from './scenes'
import './reading.css'

/** How often the app looks whether Claude came in, in milliseconds. */
const LOOK_EVERY = 3_000

interface SetupProps {
  readings: Readings
  onClose(): void
}

/** Links the architect's own Claude account in three pictures, shows what is linked, and ends it. */
export function ClaudeSetup({ readings, onClose }: SetupProps) {
  const account = useStore(readings.state, (one) => one.account)
  const { run, refusal } = useTask()
  useEffect(() => { void run(readings.refresh) }, [])
  if (account) return <Linked account={account} readings={readings} onClose={onClose} />
  return (
    <Dialog title="Votre compte Claude" onClose={onClose}>
      {refusal ?? <p role="status">Chargement</p>}
      <div className="dialog-buttons"><button type="button" className="button" onClick={onClose}>Fermer</button></div>
    </Dialog>
  )
}

function Linked({ account: { address, connections }, readings, onClose }: SetupProps & { account: ClaudeAccount }) {
  const [leaving, setLeaving] = useState<Connection | null>(null)
  const { run, refusal, isBusy } = useTask()
  // The steps stay after Claude came in: its tools are still to be allowed.
  const [before, setBefore] = useState(connections.length)
  const [isSteps, setIsSteps] = useState(connections.length === 0)
  const isJoined = isSteps && connections.length > before

  useEffect(() => {
    if (!isSteps) return
    const timer = setInterval(() => { if (document.visibilityState === 'visible') void readings.refresh().catch(() => undefined) }, LOOK_EVERY)
    return () => clearInterval(timer)
  }, [isSteps])

  async function leave(connection: Connection) {
    await readings.home.claude!.disconnect(connection.id)
    await readings.refresh()
    setLeaving(null)
    if (connections.length === 1) addOne(0)
  }
  function addOne(count: number) {
    setBefore(count)
    setIsSteps(true)
  }

  if (leaving) {
    return (
      <Dialog title="Retirer ce compte Claude ?" onClose={() => setLeaving(null)}>
        <p>Il ne pourra plus rien lire ni proposer. Ce qu'il a déjà lu reste dans vos projets.</p>
        {refusal}
        <div className="dialog-buttons">
          <button type="button" className="button" onClick={() => setLeaving(null)}>Garder</button>
          <button type="button" className="button is-main" disabled={isBusy} onClick={() => void run(() => leave(leaving))}>Retirer</button>
        </div>
      </Dialog>
    )
  }

  return (
    <Dialog title={isSteps ? 'Relier votre compte Claude' : 'Votre compte Claude'} isWide onClose={onClose}>
      {!isSteps && (
        <ul className="rows claude-connections">
          {connections.map((one) => (
            <li key={one.id}>
              <span>{one.name}<small>{typeset(`Relié ${onDay(one.since)}${one.used === null ? ', pas encore utilisé' : `, utilisé ${onDay(one.used)}`}`)}</small></span>
              <button type="button" className="link" onClick={() => setLeaving(one)}>Retirer</button>
            </li>
          ))}
        </ul>
      )}
      {isSteps && (
        <>
          <p role="status">{isJoined ? 'Claude est relié. Il reste à régler ses outils.' : typeset('À faire une fois, de préférence sur un ordinateur. Le forfait gratuit suffit : il accepte un connecteur.')}</p>
          <ol className="claude-scenes">
            <li><AddScene /><p>Dans Claude, le nom et l'adresse sont déjà remplis. Ajoutez, puis connectez.</p><a className="button is-main" href={addAddress(address)} target="_blank" rel="noreferrer">Ouvrir Claude</a></li>
            <li><AllowScene /><p>archiBuilder s'ouvre et demande si Claude peut entrer. Autorisez.</p></li>
            <li><ToolsScene /><p>{typeset('Choisissez « Toujours autoriser » pour les quatre outils, sinon Claude s\'arrête à chaque image.')}</p><a className="button" href={TOOLS_ADDRESS} target="_blank" rel="noreferrer">Régler les outils</a></li>
          </ol>
          <p className="note is-quiet claude-address">Adresse du connecteur : <span>{address}</span></p>
        </>
      )}
      {refusal}
      <div className="dialog-buttons">
        {!isSteps && <button type="button" className="button" onClick={() => addOne(connections.length)}>Relier un autre compte</button>}
        <button type="button" className={`button${isSteps && !isJoined ? '' : ' is-main'}`} onClick={onClose}>{isSteps && !isJoined ? 'Plus tard' : 'Terminé'}</button>
      </div>
    </Dialog>
  )
}
