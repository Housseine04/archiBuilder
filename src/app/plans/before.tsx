import { useState } from 'react'
import type { Id } from '../../core/types'
import type { NotYet } from '../../draw'
import { missingFor, missingForSheets } from '../../draw/missing'
import { useDesk, useStage } from '../context'
import { typeset } from '../number'
import { SettingsLink } from '../panels/settings-link'
import { SettingsDialog } from '../projects/settings-form'
import { awaited } from './awaited'
import { SheetView } from './sheet-view'
import type { TooLarge } from './sheets'

export { awaited }

/** The ways to what a drawing waits for. */
export interface Ways {
  /** Goes to the drawing screen, on some storey or where one was. */
  onDraw(storey: Id | null): void
  onStoreys(): void
}

/** In place of every drawing, while the project has no storey. */
export function NoDrawing({ onStoreys }: Ways) {
  const project = useDesk((state) => state.project)
  return <Before sentences={awaited(project)} action="Ajouter un étage" onAct={onStoreys} />
}

/** In place of one sheet: what it waits for, and the way there. A drawing that is only larger than its sheet is shown under it. */
export const NotDrawn = (known: (NotYet | TooLarge) & Pick<Ways, 'onDraw'>) => ('tooLarge' in known
  ? (
    <>
      <div className="too-large">{known.missing.map((text) => <p key={text}>{typeset(text)}</p>)}<SettingsLink>Réglages du projet</SettingsLink></div>
      <SheetView {...known.tooLarge} />
    </>
  )
  : <Waiting {...known} />)

function Waiting({ id, missing, onDraw }: NotYet & Pick<Ways, 'onDraw'>) {
  const { settings, elements } = useDesk((state) => state.project)
  const hasVolume = useStage((state) => state.extent !== null)
  const [isOpen, setIsOpen] = useState(false)
  const kind = id === 'roof-plan' ? 'plan' : id.slice(0, id.indexOf(':')) as Parameters<typeof missingFor>[0]
  const storey = id.startsWith('plan:') ? id.slice('plan:'.length) : null
  const isBare = storey === null ? !hasVolume : Object.values(elements).every((element) => element.storey !== storey)
  const isReady = missingForSheets(settings).length + missingFor(kind, settings).length === 0
  return (
    <>
      <Before sentences={missing} {...(isBare && isReady ? { action: 'Dessiner', onAct: () => onDraw(storey) } : { action: 'Compléter les réglages', onAct: () => setIsOpen(true) })} />
      {isOpen && <SettingsDialog onClose={() => setIsOpen(false)} />}
    </>
  )
}

const Before = ({ sentences, action, onAct }: { sentences: readonly string[]; action: string; onAct(): void }) => (
  <div className="before">
    <ul>{sentences.map((text) => <li key={text}>{typeset(text)}</li>)}</ul>
    <button type="button" className="button is-main" onClick={onAct}>{action}</button>
  </div>
)
