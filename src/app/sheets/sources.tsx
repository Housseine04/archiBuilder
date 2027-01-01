import type { Place } from '../../core/links'
import type { Field, Project } from '../../core/types'
import { find } from '../../core/values'
import { sourcesOfAll, type Source } from '../../sheets/notes'
import { useDesk } from '../context'
import { useNavigation } from '../navigation'
import { typeset } from '../number'
import type { SheetPlace } from '../part'
import { Icon } from '../parts/icons'
import './sources.css'

/** Where on the architect's own sheets these values were read. A touch shows the place. */
export function Sources({ places }: { places: ReadonlyArray<Place & { field?: Field }> }) {
  const project = useDesk((state) => state.project)
  const { openSheet } = useNavigation()
  return <SourceList project={project} sources={sourcesOfAll(project, places).filter(({ sheet }) => find(project.sheets, sheet))} onOpen={openSheet} />
}

export const SourceList = ({ project, sources, onOpen }: { project: Project; sources: readonly Source[]; onOpen(place: SheetPlace): void }) => sources.length > 0 && (
  <ul className="sources" aria-label="Relevé sur les feuilles">
    {sources.map(({ sheet, at, text }) => (
      <li key={`${sheet} ${at} ${text}`}>
        <button type="button" onClick={() => onOpen({ sheet, ...(at && { at }) })}>
          <Icon name="sheets" />
          <span>{typeset(text)}<small>{find(project.sheets, sheet)?.name}</small></span>
        </button>
      </li>
    ))}
  </ul>
)
