import { useEffect, useState } from 'react'
import type { Sheet } from '../../core/types'
import { findingsOf, isLaid, layingOf, type KeptReading } from '../../reading'
import { useDesk, useWorkshop } from '../context'
import { typeset } from '../number'
import { onDay } from '../online/when'
import { useRefusal } from '../parts/refusal'
import { useStore } from '../store'
import { useCompared } from './compared'
import { useClaude, useReview } from './own'
import { ReadDialog } from './read-dialog'

/** On a sheet: what Claude read there, or the way to have it read. */
export function ClaudeOnSheet({ sheet }: { sheet: Sheet }) {
  const { readings } = useClaude()
  const review = useReview()
  const project = useDesk((state) => state.project)
  const reading = useStore(readings.state, ({ sheets }) => sheets?.get(sheet.id)?.reading)
  const { desk } = useWorkshop()
  const { tell, refusal } = useRefusal()
  const [isOpen, setIsOpen] = useState(false)
  // Read for a sheet that shows nothing known yet, it changed nothing in the project that would have told.
  useEffect(() => { void readings.refresh().catch(() => undefined) }, [readings])
  const { differences } = useCompared(sheet, reading ?? null)
  const count = reading ? findingsOf(project, sheet.id).length : 0
  /** Its scale and its place: a figure of the sheet would only give the scale. */
  function lay(read: KeptReading) {
    const to = layingOf(project, read)
    tell(to ? desk.run(`${sheet.name} calée d'après sa lecture`, [{ do: 'set', in: 'sheets', id: sheet.id, field: ['placed'], to }]) : "Aucune cote lue ne donne l'échelle de cette feuille.")
  }
  const isLeft = sheet.shows.kind === 'unknown' || count + differences.length > 0
  return (
    <>
      <h3>Lecture</h3>
      {reading
        ? (
          <>
            <p className="note">{typeset([`Lue avec Claude ${onDay(reading.at)}.`, ...leftText(sheet, count, differences.length)].join(' '))}</p>
            <div className="claude-ways">
              <button type="button" className={`button${isLeft ? ' is-main' : ''}`} onClick={() => review(sheet.id)}>{isLeft ? 'Vérifier' : 'Revoir'}</button>
              <button type="button" className="link" onClick={() => setIsOpen(true)}>Relire</button>
              {sheet.shows.kind === 'plan' && !isLaid(sheet) && <button type="button" className="link" onClick={() => lay(reading)}>Caler d'après la lecture</button>}
            </div>
            {refusal}
          </>
        )
        : <button type="button" className="button" onClick={() => setIsOpen(true)}>Lire avec Claude</button>}
      {isOpen && <ReadDialog sheet={sheet.id} onClose={() => setIsOpen(false)} />}
    </>
  )
}

/** What is left to do with its reading, in sentences. */
function leftText(sheet: Sheet, findings: number, differences: number): string[] {
  if (sheet.shows.kind === 'unknown') return ["Dites ce qu'elle montre pour que la lecture entre dans le projet."]
  if (findings + differences === 0) return ['Tout est vérifié.']
  return [
    ...(findings > 0 ? [findings === 1 ? '1 lecture à vérifier.' : `${findings} lectures à vérifier.`] : []),
    ...(differences > 0 ? [differences === 1 ? '1 différence avec le projet.' : `${differences} différences avec le projet.`] : []),
  ]
}
