import type { Place } from '../../core/links'
import type { Field } from '../../core/types'
import { find } from '../../core/values'
import { sourcesOf } from '../../sheets/notes'
import { useDesk } from '../context'
import { useNavigation } from '../navigation'
import { typeset } from '../number'
import { Icon } from '../parts/icons'
import './sources.css'

/** Where on the architect's own sheets these values were read. A touch shows the place. */
export function Sources({ places }: { places: ReadonlyArray<Place & { field?: Field }> }) {
  const project = useDesk((state) => state.project)
  const { openSheet } = useNavigation()
  const sources = places.flatMap((place) => sourcesOf(project, place)).filter(({ sheet }) => find(project.sheets, sheet))
  if (sources.length === 0) return null
  return (
    <ul className="sources" aria-label="Relevé sur les feuilles">
      {sources.map(({ sheet, at, text }) => (
        <li key={`${sheet} ${at} ${text}`}>
          <button type="button" onClick={() => openSheet({ sheet, ...(at && { at }) })}>
            <Icon name="sheets" />
            <span>{typeset(text)}<small>{find(project.sheets, sheet)?.name}</small></span>
          </button>
        </li>
      ))}
    </ul>
  )
}
