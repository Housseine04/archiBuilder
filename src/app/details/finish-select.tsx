import type { Command, Element, Field, Finish, Id, Project } from '../../core/types'
import { fieldOf } from '../../core/put'
import { find } from '../../core/values'
import { dress, isSameLook, type Look } from '../facade'
import { common, setAll } from '../panels/common'
import { readyFor, suits, type Purpose } from '../panels/finish-names'
import { SelectField } from '../parts/select-field'
import { useRefusal } from '../parts/refusal'
import type { Detail } from './detail'

interface FinishSelectProps {
  detail: Detail
  field: Field
  label: string
  purpose: Purpose
  /** What is seen without a finish. */
  none: string
}

/** The finish of a small part: one of the project, or a ready one that is added to it. */
export function FinishSelect({ detail: { project, elements, run }, field, label, purpose, none }: FinishSelectProps) {
  const { tell, refusal } = useRefusal()
  const chosen = common(elements, (element) => (fieldOf(element, field) ?? null) as Id | null)
  const own = Object.values(project.finishes).filter((finish) => suits(purpose, finish) || finish.id === chosen?.value)
  const ready = readyFor(purpose).filter((finish) => !own.some((one) => isSameLook(one, finish)))
  const give = (finish: Finish | null) => tell(run(`${label} : ${finish?.name ?? none}`, dressPart(project, elements, field, finish)))
  const colour = chosen?.value && find(project.finishes, chosen.value)?.colour
  return (
    <>
      <div className="finish-select">
        <SelectField
          label={label} value={chosen?.value ?? null} isMixed={!chosen} none={{ name: none, onChoose: () => give(null) }}
          options={[...own.map(({ id, name }) => ({ value: id, name, group: 'Dans ce projet' })), ...ready.map(({ id, name }) => ({ value: `ready/${id}`, name, group: 'À ajouter' }))]}
          onChange={(value) => give(own.find(({ id }) => id === value) ?? ready.find(({ id }) => `ready/${id}` === value)!)}
        />
        <span className={`finish-chip${colour ? '' : ' is-none'}`} style={colour ? { background: colour } : undefined} aria-hidden="true" />
      </div>
      {refusal}
    </>
  )
}

/** Gives a finish to a part of some elements, and adds it to the project when it is not there yet. */
export function dressPart(project: Project, elements: readonly Element[], field: Field, look: Look | null): Command[] {
  const added = dress(project, [], ['finish'], look)
  const [first] = added
  const id = first?.do === 'add' ? first.entry.id : look && Object.values(project.finishes).find((finish) => isSameLook(finish, look))!.id
  return [...added, ...setAll('elements', elements, field, id)]
}
