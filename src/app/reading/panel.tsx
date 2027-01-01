import { useEffect, useMemo, useState } from 'react'
import type { Command } from '../../core/types'
import { find } from '../../core/values'
import { accepted, corrected, findingsOf, rejected, type Finding } from '../../reading'
import type { Work } from '../../reading/exchange'
import { useDesk, useWorkshop } from '../context'
import { typeset } from '../number'
import { useTask } from '../online/use-task'
import { usePanel } from '../panels/pages'
import { useRefusal } from '../parts/refusal'
import { useStore } from '../store'
import { ClaudeSetup } from './claude-setup'
import { CopyLine } from './copy-line'
import { doubtOf } from './doubt'
import { FindingCard } from './finding-card'
import { useAccount, type Gate } from './gate'
import { desktopAddress, isComputer, NEW_ADDRESS } from './links'
import { useClaude, useReview } from './own'
import { ReadDialog } from './read-dialog'
import { SheetRow } from './sheet-row'
import './reading.css'

/** What is asked of Claude beside the maquette or the plan, and what it proposed since. */
export function ClaudePanel() {
  const { gate, home: { claude } } = useClaude().readings
  return (
    <>
      {gate && claude
        ? <Wish gate={gate} start={claude.startChange} />
        : <p className="note">{typeset('Ce projet est seulement sur cet appareil. Pour demander un changement à Claude, le projet doit être en ligne.')}</p>}
      <Proposed />
      <Sheets />
    </>
  )
}

/** A change asked in plain French: Claude gets it with one paste. */
function Wish({ gate, start }: { gate: Gate; start(): Promise<Work> }) {
  const { online } = useWorkshop()
  const account = useAccount(gate)
  const isConnected = (account?.connections.length ?? 0) > 0
  const [isSetup, setIsSetup] = useState(false)
  const [wish, setWish] = useState('')
  const [work, setWork] = useState<Work | null>(null)
  const { run, useReading, refusal } = useTask()
  useReading(online, gate.refresh)
  // Ready before the touch: Safari only copies at the very moment of a touch.
  useEffect(() => { if (isConnected && !work) void run(async () => setWork(await start())) }, [isConnected, account])

  const line = `${work?.line ?? ''}${wish.trim()}`
  return (
    <>
      {account && !isConnected && (
        <div className="claude-join is-narrow">
          <p>Reliez votre compte Claude pour lui demander un changement. C'est à faire une seule fois.</p>
          <button type="button" className="button is-main" onClick={() => setIsSetup(true)}>Relier Claude</button>
        </div>
      )}
      {isConnected && (
        <>
          <label className="claude-wish">
            <span>Demander un changement</span>
            <textarea rows={3} value={wish} onChange={(event) => setWish(event.target.value)} />
          </label>
          {work && wish.trim() !== '' && (
            // Another text is not copied yet.
            <CopyLine key={line} text={line} action="Copier pour Claude">
              <a className="button" href={NEW_ADDRESS} target="_blank" rel="noreferrer">Ouvrir Claude</a>
              {isComputer() && <a className="link" href={desktopAddress(line)}>App Claude, demande déjà écrite</a>}
            </CopyLine>
          )}
          <p className="note is-quiet">{typeset('Ce que Claude change apparaît aussitôt ici et s\'annule en une fois.')}</p>
        </>
      )}
      {refusal}
      {isSetup && <ClaudeSetup gate={gate} onClose={() => setIsSetup(false)} />}
    </>
  )
}

/** What Claude changed for a request, to accept or refuse one by one. */
function Proposed() {
  const { desk } = useWorkshop()
  const { select } = usePanel()
  const project = useDesk((state) => state.project)
  const findings = useMemo(() => findingsOf(project, null), [project])
  const [open, setOpen] = useState<string | null>(null)
  const { tell, refusal } = useRefusal()
  const settle = (label: string, commands: Command[]) => {
    const reason = desk.run(label, commands)
    tell(reason)
    return reason
  }
  function look({ id, in: collection, entry }: Finding) {
    setOpen(id === open ? null : id)
    if (id !== open && collection === 'elements' && find(project.elements, entry)) select([entry])
  }
  return findings.length > 0 && (
    <div className="claude-group">
      <h3><span>Proposé par Claude <span className="figure">{findings.length}</span></span>{findings.length > 1 && <button type="button" className="link" onClick={() => settle('Accepter ce que Claude propose', accepted(findings))}>Tout accepter</button>}</h3>
      {refusal}
      <ul>
        {findings.map((finding) => (
          <FindingCard
            key={finding.id} finding={finding} doubt={doubtOf(finding, [])} isOpen={finding.id === open} onOpen={() => look(finding)}
            onAccept={() => void settle(`Accepter : ${finding.text}`, accepted([finding]))}
            onReject={() => void settle(`Refuser : ${finding.text}`, rejected(project, [finding]))}
            onCorrect={(field, value) => settle(`Corriger : ${finding.text}`, corrected(finding, field, value))}
          />
        ))}
      </ul>
    </div>
  )
}

/** The sheets that Claude read, with what is left to check. */
function Sheets() {
  const project = useDesk((state) => state.project)
  const { readings } = useClaude()
  const states = useStore(readings.state, ({ sheets }) => sheets)
  const review = useReview()
  const [isReading, setIsReading] = useState(false)
  const read = Object.values(project.sheets).filter(({ id }) => states?.get(id)?.reading)
  return (
    <>
      <h3>Lecture des feuilles</h3>
      <ul className="rows claude-sheets">{read.map((sheet) => <SheetRow key={sheet.id} project={project} sheet={sheet} isRead onReview={review} />)}</ul>
      <button type="button" className="button" onClick={() => setIsReading(true)}>Lire avec Claude</button>
      {isReading && <ReadDialog onClose={() => setIsReading(false)} />}
    </>
  )
}
