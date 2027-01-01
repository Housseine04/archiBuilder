import { useState } from 'react'
import type { CroquisChoices, CroquisId, Project } from '../../core/types'
import type { CroquisSheet } from '../../croquis'
import { withHand, withPart, withServing, withView } from '../../croquis/choices'
import { roleOf } from '../../croquis/serving'
import { handOf } from '../../croquis/tools'
import { Choice } from '../parts/choice'
import { Dial } from '../parts/dial'
import { Fold } from '../parts/fold'
import { SelectField } from '../parts/select-field'
import { Switch } from '../parts/switch'
import type { Change } from './croquis'

export const TOOLS = [{ value: 'ink', name: 'Encre' }, { value: 'pencil', name: 'Crayon' }, { value: 'felt', name: 'Feutre' }] as const
/** How the hand goes. Drawing choices. */
const GAITS = [{ value: '0.15', name: 'Posée' }, { value: '0.5', name: 'Libre' }, { value: '0.9', name: 'Vive' }] as const
const EYES = [{ value: 'street', name: 'De la rue' }, { value: 'above', name: "D'en haut" }] as const
const ROLES = [{ value: 'served', name: 'Servie' }, { value: 'serving', name: 'Servante' }] as const
/** Where someone can be drawn to give the scale. */
const PEOPLED: readonly CroquisId[] = ['angle', 'section', 'facades']

interface LookProps {
  project: Project
  sheet: CroquisSheet
  choices: CroquisChoices
  onChange: Change
}

/** The hand that draws, what it looks at and what it shows. */
export function LookChoices({ project, sheet: { id, towards }, choices, onChange }: LookProps) {
  const { tool, looseness, seed } = handOf(choices)
  const isShown = (part: 'facts' | 'people') => !choices.hides?.includes(part)
  return (
    <>
      <h3>Main</h3>
      <Choice label="Outil" options={TOOLS} value={tool} onChange={(next) => onChange('Main des croquis', (all) => withHand(all, { tool: next }))} />
      <Choice label="Allure" options={GAITS} value={GAITS.find(({ value }) => Number(value) === looseness)?.value ?? null} onChange={(next) => onChange('Main des croquis', (all) => withHand(all, { looseness: Number(next) }))} />
      <button type="button" className="link" onClick={() => onChange('Redessiner les croquis', (all) => withHand(all, { seed: seed + 1 }))}>Redessiner autrement</button>
      {(towards !== undefined || id === 'section') && <h3>Vue</h3>}
      {id === 'angle' && <Choice label="Hauteur du regard" options={EYES} value={choices.eye ?? 'street'} onChange={(eye) => onChange('Vue des croquis', (all) => withView(all, { eye: eye === 'street' ? undefined : eye }))} />}
      {towards !== undefined && <Sight key={towards} project={project} towards={towards} isChosen={choices.towards !== undefined} onChange={onChange} />}
      {id === 'section' && Object.keys(project.sections).length > 0 && (
        <SelectField
          label="Coupe" value={choices.section ?? null} options={Object.values(project.sections).map(({ id: value, name }) => ({ value, name }))}
          none={{ name: 'La plus parlante', onChoose: () => onChange('Vue des croquis', (all) => withView(all, { section: undefined })) }}
          onChange={(section) => onChange('Vue des croquis', (all) => withView(all, { section }))}
        />
      )}
      {id === 'plans' && <Roles project={project} choices={choices} onChange={onChange} />}
      <h3>Sur les croquis</h3>
      <Switch label="Ce que dit le projet" isOn={isShown('facts')} onChange={(isOn) => onChange('Notes des croquis', (all) => withPart(all, 'facts', isOn))} />
      {PEOPLED.includes(id) && <Switch label="Personnages" isOn={isShown('people')} onChange={(isOn) => onChange('Personnages des croquis', (all) => withPart(all, 'people', isOn))} />}
    </>
  )
}

/** The direction is kept once the hand lets go: one turn is one step to undo. */
function Sight({ project, towards, isChosen, onChange }: { project: Project; towards: number; isChosen: boolean; onChange: Change }) {
  const [draft, setDraft] = useState<number | null>(null)
  const commit = () => {
    if (draft !== null) onChange('Vue des croquis', (all) => withView(all, { towards: draft }))
  }
  return (
    <>
      <Dial label="Direction du regard" look="sight" project={project} value={draft ?? Math.round(towards)} onChange={setDraft} onDone={commit} />
      {isChosen && <button type="button" className="link" onClick={() => onChange('Vue des croquis', (all) => withView(all, { towards: undefined }))}>Reprendre la vue la plus parlante</button>}
    </>
  )
}

/** Which rooms serve the others: their names say it, and the architect can say otherwise. */
function Roles({ project, choices, onChange }: Omit<LookProps, 'sheet'>) {
  const rooms = Object.values(project.elements).filter((element) => element.type === 'room' && element.use === 'interior')
  const open = rooms.filter(({ id }) => roleOf({ project, choices }, id) === 'unknown').length
  return (
    <Fold label="Pièces servies et servantes" summary={open > 0 ? `${open} à dire` : undefined}>
      <ul className="croquis-rooms">
        {rooms.map(({ id, name }) => {
          const role = roleOf({ project, choices }, id)
          return (
            <li key={id}>
              <span>{name || 'Sans nom'}</span>
              <Choice label={name || 'Sans nom'} options={ROLES} value={role === 'unknown' ? null : role} onChange={(next) => onChange('Pièces servantes', (all) => withServing(all, id, next === 'serving'))} />
            </li>
          )
        })}
      </ul>
    </Fold>
  )
}
