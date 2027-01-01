import type { Command, Project, Sheet } from '../../core/types'
import { suggestionsFor, type KeptReading, type Suggestion } from '../../reading'
import { useNavigation } from '../navigation'
import { typeset } from '../number'
import { useRefusal } from '../parts/refusal'
import { SelectField } from '../parts/select-field'
import { optionsOf, showsOf } from '../sheets/shows'

interface WhatShowsProps {
  project: Project
  sheet: Sheet
  reading: KeptReading
  others: readonly KeptReading[]
  run(label: string, commands: Command[]): string | null
}

const valueOf = ({ shows }: Suggestion) => (shows.id === null ? null : `${shows.kind}:${shows.id}`)

/** What Claude thinks that the sheet shows, with its reasons. Nothing goes in the project before the architect said it. */
export function WhatShows({ project, sheet, reading, others, run }: WhatShowsProps) {
  const { tell, refusal } = useRefusal()
  const { openPanel } = useNavigation()
  const suggestions = suggestionsFor(project, sheet, reading, others).slice(0, 3)
  const options = optionsOf(project)
  // Its reading goes in the project by itself as soon as this is known.
  const choose = (value: string) => tell(run('Ce que montre la feuille', [{ do: 'set', in: 'sheets', id: sheet.id, field: ['shows'], to: showsOf(value) }]))
  return (
    <div className="claude-shows">
      <p>{typeset('Que montre cette feuille ? Sa lecture entrera alors dans le projet.')}</p>
      {suggestions.map((one) => {
        const value = valueOf(one)
        if (value === null) {
          return (
            <div key={one.shows.name}>
              <p className="note">{typeset(`Sans doute « ${one.shows.name} », qui n'est pas encore dans le projet. Ajoutez-le, puis revenez ici.`)}</p>
              {one.shows.kind === 'plan' && <button type="button" className="link" onClick={() => openPanel('storeys')}>Ouvrir les étages</button>}
            </div>
          )
        }
        return <button key={value} type="button" className="button" onClick={() => choose(value)}>{options.find((option) => option.value === value)?.name ?? one.shows.name}<small>{typeset(one.reasons.join(', '))}</small></button>
      })}
      {options.length > suggestions.length && <SelectField label="Autre" options={options} value={null} onChange={choose} />}
      {refusal}
    </div>
  )
}
