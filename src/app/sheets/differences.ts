import { decimal, metres } from '../../core/french'
import type { Project, WrittenDimension } from '../../core/types'
import { differ, find } from '../../core/values'
import type { Note } from '../../sheets/notes'
import { measuredOn } from '../../sheets/notes'

/** "+0,02 m", "−0,10 m", "0,00 m". */
export const signedText = (value: number) => `${Math.abs(value) < 0.0005 ? '' : value > 0 ? '+' : '−'}${decimal(Math.abs(value))}\u00a0m`

export interface Compared {
  text: string
  /** Further from each other than the project accepts. */
  isApart: boolean
}

/** What the sheet measures beside what it says, or null when it cannot be told. */
export function comparedOn(project: Project, note: Note): Compared | null {
  const dimension: WrittenDimension | undefined = note.place.in === 'dimensions' ? find(project.dimensions, note.place.id) : undefined
  const found = dimension && measuredOn(project, dimension)
  if (!found) return null
  return { text: `mesuré ${metres(found.length)}, écart ${signedText(found.difference)}`, isApart: differ(found.length, dimension.value, project.settings.tolerance.length) }
}
