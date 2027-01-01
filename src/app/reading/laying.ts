import type { Project, Sheet } from '../../core/types'
import { find } from '../../core/values'
import { isLaid, layingOf, type KeptReading } from '../../reading'
import { isElsewhere } from './marks'

/** What the figures read on a sheet still have to give it. */
export interface Laying {
  to: NonNullable<Sheet['placed']>
  text: string
  action: string
}

/** Null when the sheet has its scale and its place, or when its figures do not give them. */
export function layingFor(project: Project, reading: KeptReading): Laying | null {
  const sheet = find(project.sheets, reading.sheet)
  if (!sheet) return null
  const isPlan = sheet.shows.kind === 'plan'
  if (isPlan ? isLaid(sheet) : sheet.placed) return null
  const to = isElsewhere(project, reading) ? null : layingOf(project, reading)
  if (!to) return null
  return isPlan
    ? { to, text: sheet.placed ? 'Les cotes lues donnent sa place sous le dessin.' : 'Les cotes lues donnent son échelle, et sa place sous le dessin.', action: "Caler d'après la lecture" }
    : { to, text: 'Les cotes lues donnent son échelle.', action: "Donner l'échelle d'après la lecture" }
}
