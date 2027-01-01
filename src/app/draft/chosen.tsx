import { capital, elementNames } from '../../core/french'
import type { Element, Project } from '../../core/types'
import { find } from '../../core/values'
import { modelOf } from '../../library'
import { useDesk } from '../context'
import { typeset } from '../number'
import { useBoard } from './bench'

/** In words, what is selected. */
export function Chosen() {
  const project = useDesk((state) => state.project)
  const selected = useBoard((state) => state.selected)
  const elements = selected.flatMap((id) => find(project.elements, id) ?? [])
  const names = [
    ...(elements.length > 0 ? [nameOf(project, elements)] : []),
    ...selected.flatMap((id) => find(project.sections, id)?.name ?? []),
  ]
  return <p className="draft-chosen">{names.length > 0 ? typeset(names.join(', ')) : "Rien n'est sélectionné."}</p>
}

/** A piece of furniture is called by its model. */
function nameOf(project: Project, elements: readonly Element[]): string {
  const [only] = elements
  const model = elements.length === 1 && only?.type === 'item' && !only.name ? modelOf(only.model) : undefined
  return model?.name ?? capital(elementNames(project, elements))
}
