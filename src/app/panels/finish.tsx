import { useState } from 'react'
import type { Element, Id } from '../../core/types'
import { fieldOf } from '../../core/put'
import { find } from '../../core/values'
import { useDesk, useShelf } from '../context'
import { dress, isSameLook, reached, sideOf, type FinishField, type Look, type Reach } from '../facade'
import { Choice } from '../parts/choice'
import { ColourField } from '../parts/colour-field'
import { Fold } from '../parts/fold'
import { useRefusal } from '../parts/refusal'
import { Swatch } from '../parts/swatch'
import { common, type Some } from './common'
import { PATTERNS, readyFor, suits, type Purpose } from './finish-names'
import { useRun } from './run'
import { kindsText } from './words'

interface FinishPickerProps {
  /** "Finition de façade", "Couleur du cadre". */
  label: string
  elements: Some<Element>
  field: FinishField
  purpose: Purpose
  /** What the element alone is called where one chooses how far the finish goes: "Ce mur". */
  own: string
  /** What is seen without a finish. */
  none: string
  isOpen?: boolean
}

/** The finish of one or several elements, given to them alone or to all those like them. */
export function FinishPicker({ label, elements, field, purpose, own, none, isOpen = false }: FinishPickerProps) {
  const project = useDesk((state) => state.project)
  const library = useShelf((state) => state.library)
  const run = useRun()
  const [reach, setReach] = useState<Reach>('one')
  const { tell, refusal } = useRefusal()
  const shared = common(elements, (element) => fieldOf(element, field) as Id | undefined)
  const current = shared?.value === undefined ? undefined : find(project.finishes, shared.value)
  const side = common(elements, (element) => sideOf(project, element))?.value
  const all = reached(project, elements, reach)

  const give = (look: Look | null) => tell(run(`${label} : ${look?.name ?? none}`, dress(project, all, field, look)))

  const inProject = Object.values(project.finishes).filter((finish) => suits(purpose, finish) || finish.id === current?.id)
  const mine = library.flatMap((one): Look[] => (one.kind === 'finish' ? [{ name: one.name, ...one.finish }] : []))
  const others = (looks: readonly Look[], known: readonly Look[]) => looks.filter((look) => suits(purpose, look) && !known.some((one) => isSameLook(one, look)))
  const own2 = others(mine, inProject)
  const groups = [
    { name: 'Dans ce projet', looks: inProject },
    { name: 'Ma bibliothèque', looks: own2 },
    { name: 'À ajouter', looks: others(readyFor(purpose), [...inProject, ...own2]) },
  ].filter(({ looks }) => looks.length > 0)

  return (
    <Fold label={label} isOpen={isOpen} summary={<>{shared ? current?.name ?? none : 'Plusieurs'}{current && <Swatch finish={current} />}</>}>
      <Choice<Reach>
        label="Où l'appliquer" value={reach} onChange={setReach}
        options={[{ value: 'one', name: own }, { value: 'storey', name: 'Étage' }, ...(side ? [{ value: 'side' as const, name: find(project.elevations, side)!.name }] : []), { value: 'all', name: 'Tout' }]}
      />
      {reach !== 'one' && <p className="note is-quiet">S'applique à {kindsText(all)}.</p>}
      {groups.map(({ name, looks }) => (
        <section key={name}>
          {groups.length > 1 && <h4>{name}</h4>}
          <ul className="swatches">
            {looks.map((look) => (
              <li key={`${look.name} ${look.pattern} ${look.colour}`}>
                <button type="button" aria-pressed={current !== undefined && isSameLook(current, look)} onClick={() => give(look)}><Swatch finish={look} /><span>{look.name}</span></button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <ColourField
        label={`Autre couleur${current ? `, en ${PATTERNS[current.pattern].toLowerCase()}` : ''}`} value={current?.colour ?? null} none={shared ? 'Aucune' : 'Plusieurs'}
        onChange={(colour) => { const pattern = current?.pattern ?? 'plain'; give({ name: `${PATTERNS[pattern]} ${colour}`, pattern, colour }) }}
      />
      {(!shared || shared.value !== undefined) && <button type="button" className="link" onClick={() => give(null)}>{none}</button>}
      {refusal}
    </Fold>
  )
}
