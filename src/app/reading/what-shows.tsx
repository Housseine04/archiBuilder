import type { Command, Id, Project, Sheet } from '../../core/types'
import { suggestionsFor, type KeptReading, type Suggestion } from '../../reading'
import { useNavigation } from '../navigation'
import { typeset } from '../number'
import { useRefusal } from '../parts/refusal'
import { SelectField } from '../parts/select-field'
import { optionsOf, showsOf } from '../sheets/shows'
import { onNewStorey } from './new-storey'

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
  const suggestions = suggestionsFor(project, sheet, reading, others).slice(0, 3)
  const options = optionsOf(project)
  // Its reading goes in the project by itself as soon as this is known.
  const choose = (value: string) => tell(run('Ce que montre la feuille', [{ do: 'set', in: 'sheets', id: sheet.id, field: ['shows'], to: showsOf(value) }]))
  return (
    <div className="claude-shows">
      <p>{typeset('Que montre cette feuille ? Sa lecture entrera alors dans le projet.')}</p>
      {suggestions.map((one) => {
        const value = valueOf(one)
        if (value === null) return <NotThere key={one.shows.name} {...one} project={project} sheet={sheet.id} run={(label, commands) => tell(run(label, commands))} />
        return <button key={value} type="button" className="button" onClick={() => choose(value)}>{options.find((option) => option.value === value)?.name ?? one.shows.name}<small>{typeset(one.reasons.join(', '))}</small></button>
      })}
      {options.length > suggestions.length && <SelectField label={suggestions.length > 0 ? 'Autre' : 'La feuille montre'} options={options} value={null} onChange={choose} />}
      {refusal}
    </div>
  )
}

/** A storey or a section that the project does not have yet: added at once when nothing else has to be said, or else where it is made. */
function NotThere({ shows: { kind, name }, reasons, project, sheet, run }: Suggestion & { project: Project; sheet: Id; run(label: string, commands: Command[]): void }) {
  const { openPanel, goTo } = useNavigation()
  const added = kind === 'plan' ? onNewStorey(project, sheet, name) : null
  if (added) {
    return <button type="button" className="button" onClick={() => run(`Étage ${name}`, added)}>Plan {name}<small>{typeset(`${reasons.join(', ')} : il est ajouté, et sa hauteur sera demandée`)}</small></button>
  }
  return (
    <div>
      <p className="note">{typeset(kind === 'plan'
        ? `Sans doute « ${name} », un étage qui n'est pas encore dans le projet. Ajoutez-le, puis revenez ici.`
        : `Sans doute « ${name} », qui n'est pas encore dans le projet. Tracez sa ligne sur un plan, avec l'outil « Coupe » du dessin, puis revenez ici.`)}</p>
      <button type="button" className="link" onClick={() => (kind === 'plan' ? openPanel('storeys') : goTo('draft'))}>{kind === 'plan' ? 'Ouvrir les étages' : 'Ouvrir le dessin'}</button>
    </div>
  )
}
