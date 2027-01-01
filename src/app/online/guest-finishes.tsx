import { usersOf } from '../../core/links'
import type { Element, Id, Project } from '../../core/types'
import { useDesk } from '../context'
import { typeset } from '../number'
import { kindsText } from '../panels/words'
import { Swatch } from '../parts/swatch'

/** What the building is covered with, each finish with its look and where it is. */
export function GuestFinishes() {
  const project = useDesk((state) => state.project)
  return (
    <div className="guest-finishes">
      <ul>
        {Object.values(project.finishes).sort((a, b) => a.name.localeCompare(b.name, 'fr')).map((finish) => (
          <li key={finish.id}><Swatch finish={finish} /><p>{typeset(finish.name)}<small>{typeset(whereText(project, finish.id))}</small></p></li>
        ))}
      </ul>
    </div>
  )
}

/** "4 murs et 2 fenêtres", also those that have it through the layers that they are made of. */
export function whereText(project: Project, finish: Id): string {
  const places = usersOf(project, 'finishes', finish).flatMap((user) => (user.in === 'assemblies' ? usersOf(project, 'assemblies', user.id) : user))
  const ids = new Set(places.flatMap((user) => (user.in === 'elements' ? user.id : [])))
  return kindsText([...ids].map((id): Element => project.elements[id]!)) ?? ''
}
