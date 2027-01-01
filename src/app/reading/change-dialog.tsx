import { useEffect, useMemo, useState } from 'react'
import type { Command, Project } from '../../core/types'
import { accepted, corrected, findingsOf, rejected } from '../../reading'
import type { Work } from '../../reading/exchange'
import { typeset } from '../number'
import { useTask } from '../online/use-task'
import { Dialog } from '../parts/dialog'
import { useRefusal } from '../parts/refusal'
import { useStore } from '../store'
import { ClaudeSetup } from './claude-setup'
import { CopyLine } from './copy-line'
import { FindingCard } from './finding-card'
import type { Readings } from './home'
import { desktopAddress, isComputer, NEW_ADDRESS } from './links'
import './reading.css'

interface ChangeDialogProps {
  project: Project
  /** Of an online project: Claude cannot reach the others. */
  readings: Readings
  /** Gives the reason in French when the change is refused, or null. */
  run(label: string, commands: Command[]): string | null
  onClose(): void
}

/** A change asked to Claude in plain French, and what it proposed since, to accept or refuse. */
export function ChangeDialog({ project, readings, run, onClose }: ChangeDialogProps) {
  const account = useStore(readings.state, (one) => one.account)
  const [isSetup, setIsSetup] = useState(false)
  const [wish, setWish] = useState('')
  const [work, setWork] = useState<Work | null>(null)
  const [chosen, setChosen] = useState<string | null>(null)
  const asking = useTask()
  const { tell, refusal } = useRefusal()
  const findings = useMemo(() => findingsOf(project, null), [project])
  const isConnected = (account?.connections.length ?? 0) > 0

  useEffect(() => { void asking.run(readings.refresh) }, [])
  // Ready before the touch: Safari only copies at the very moment of a touch.
  useEffect(() => { if (isConnected && !work) void asking.run(async () => setWork(await readings.home.claude!.startChange())) }, [isConnected])

  if (isSetup) return <ClaudeSetup readings={readings} onClose={() => setIsSetup(false)} />

  const settle = (label: string, commands: Command[]) => {
    const reason = run(label, commands)
    tell(reason)
    return reason
  }
  const line = `${work?.line ?? ''}${wish.trim()}`
  return (
    <Dialog title="Demander à Claude" isWide onClose={onClose}>
      {account && !isConnected && (
        <div className="claude-join">
          <p>Reliez d'abord votre compte Claude. C'est à faire une seule fois.</p>
          <button type="button" className="button is-main" onClick={() => setIsSetup(true)}>Relier Claude</button>
        </div>
      )}
      {work && (
        <>
          <label className="claude-wish">
            <span>Votre demande</span>
            <textarea rows={3} value={wish} onChange={(event) => setWish(event.target.value)} />
          </label>
          {wish.trim() !== '' && (
            // Another text is not copied yet.
            <CopyLine key={line} text={line} action="Copier pour Claude">
              <a className="button" href={NEW_ADDRESS} target="_blank" rel="noreferrer">Ouvrir Claude</a>
              {isComputer() && <a className="link" href={desktopAddress(line)}>App Claude, demande déjà écrite</a>}
            </CopyLine>
          )}
          <p className="note is-quiet">{typeset('Ce que Claude change apparaît aussitôt dans le projet et s\'annule en une fois. Ses valeurs attendent votre accord.')}</p>
        </>
      )}
      {asking.refusal}
      {findings.length > 0 && (
        <div className="claude-group">
          <h3><span>Proposé par Claude <span className="figure">{findings.length}</span></span>{findings.length > 1 && <button type="button" className="link" onClick={() => settle('Accepter ce que Claude propose', accepted(findings))}>Tout accepter</button>}</h3>
          {refusal}
          <ul>
            {findings.map((finding) => (
              <FindingCard
                key={finding.id} finding={finding} isOpen={finding.id === chosen} onOpen={() => setChosen(finding.id === chosen ? null : finding.id)}
                onAccept={() => void settle(`Accepter : ${finding.text}`, accepted([finding]))}
                onReject={() => void settle(`Refuser : ${finding.text}`, rejected(project, [finding]))}
                onCorrect={(field, value) => settle(`Corriger : ${finding.text}`, corrected(finding, field, value))}
              />
            ))}
          </ul>
        </div>
      )}
      <div className="dialog-buttons"><button type="button" className="button" onClick={onClose}>Fermer</button></div>
    </Dialog>
  )
}
