import type { Id, Project } from '../core/types'
import { find } from '../core/values'
import type { Shape } from '../shapes/types'
import { FILL } from './cut-marks'
import { isProposed } from './project'
import type { Ink, Mark } from './types'

/** How a part that is still open is marked: a part of it is missing, or it is only proposed. Null when nothing is open. */
export type Sign = Extract<Ink, 'incomplete' | 'proposed'> | null

/** Whether the drawings are made to be shown, without the signs of what is still open. Their title block says it in one line. */
export const isPresented = ({ settings: { style } }: Project): boolean => style?.presentation === true

/** The sign of each volume of a section or a façade. */
export const signsOf = (project: Project, shapes: ReadonlyMap<Id, Shape>) => (id: Id): Sign => {
  const element = find(project.elements, id)
  if (isPresented(project) || !element) return null
  return (shapes.get(id)?.incomplete.length ?? 0) > 0 ? 'incomplete' : isProposed(project, element) ? 'proposed' : null
}

/** The marks of a plan without these signs: what is known of a part that waits for a value is drawn with a plain line. */
export const plainMarks = (marks: readonly Mark[]): Mark[] => marks.flatMap((mark): Mark[] => {
  if (mark.ink === 'proposed') return []
  if (mark.ink !== 'incomplete') return [mark]
  switch (mark.kind) {
    case 'text': return []
    case 'area': return [{ ...mark, ink: 'opening', colour: FILL.light }]
    default: return [{ ...mark, ink: 'edge' }]
  }
})
