import { useEffect, useState } from 'react'
import type { Root } from 'react-dom/client'
import { createClient, isRefused } from '../../online/api'
import { Failure } from '../failure'
import { createSelection } from '../selection'
import { createStage } from '../stage'
import { WorkshopContext, type Workshop } from '../context'
import { createGuestDesk } from './desk'
import { GuestProject, WHOLE } from './guest-project'
import './online.css'

/** Shows what a link gives instead of the app. `token` is the secret of the address. */
export function openGuest(root: Root, token: string): void {
  root.render(<Failure><Guest token={token} /></Failure>)
}

type Answer = { is: 'waiting' } | { is: 'ended' } | { is: 'lost' } | { is: 'here'; workshop: Workshop }

const { ask } = createClient((address, init) => fetch(address, init))

function Guest({ token }: { token: string }) {
  const [answer, setAnswer] = useState<Answer>({ is: 'waiting' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let isGone = false
    setAnswer({ is: 'waiting' })
    ask('GET /api/shared', { token }).then((shared) => {
      if (isGone) return
      document.title = shared.title
      const desk = createGuestDesk(shared)
      const stage = createStage(desk, createSelection(desk))
      stage.show(WHOLE)
      // Without a shelf: a client keeps nothing, and no screen of this page asks for it.
      setAnswer({ is: 'here', workshop: { desk, stage, leave: () => undefined } as unknown as Workshop })
    }, (error: unknown) => { if (!isGone) setAnswer({ is: isRefused(error, 'missing') ? 'ended' : 'lost' }) })
    return () => { isGone = true }
  }, [token, attempt])

  if (answer.is === 'here') return <WorkshopContext value={answer.workshop}><GuestProject whole={WHOLE} readSurroundings={() => ask('GET /api/shared/surroundings', { token })} /></WorkshopContext>
  if (answer.is === 'waiting') return <p className="loading" role="status">Chargement du projet</p>
  return (
    <div className="loading" role="alert">
      {answer.is === 'ended'
        ? <><p>Ce lien n'est plus valable.</p><p>Demandez-en un nouveau à votre architecte.</p></>
        : <><p>Le projet n'a pas pu être chargé. Vérifiez votre connexion.</p><button type="button" className="button" onClick={() => setAttempt(attempt + 1)}>Réessayer</button></>}
    </div>
  )
}
