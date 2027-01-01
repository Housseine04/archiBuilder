import type { Id, Project, Sheet } from '../../core/types'
import { findingsOf } from '../../reading'
import { Icon } from '../parts/icons'

interface SheetRowProps {
  project: Project
  sheet: Sheet
  isRead: boolean
  onReview(sheet: Id): void
  onAgain?(): void
}

/** A sheet that was given to Claude: read, with what is left to check, or not yet. */
export function SheetRow({ project, sheet, isRead, onReview, onAgain }: SheetRowProps) {
  const count = isRead ? findingsOf(project, sheet.id).length : 0
  return (
    <li>
      <button type="button" disabled={!isRead} onClick={() => onReview(sheet.id)}>
        <span>{sheet.name}</span>
        <span className="figure claude-go">{!isRead ? 'En attente' : sheet.shows.kind === 'unknown' ? 'À préciser' : count === 0 ? 'Lue' : `${count} à vérifier`}{isRead && <Icon name="next" />}</span>
      </button>
      {onAgain && <button type="button" className="link claude-again" aria-label={`Relire ${sheet.name}`} onClick={onAgain}>Relire</button>}
    </li>
  )
}
