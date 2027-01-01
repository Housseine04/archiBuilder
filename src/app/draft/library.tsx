import { useState } from 'react'
import type { Id } from '../../core/types'
import { decimal } from '../../core/french'
import { models, type Model } from '../../library'
import { Icon } from '../parts/icons'
import { ModelPicture, ModelSymbol } from './model-picture'

const GROUPS = [...new Set(models.map(({ group }) => group))]

/** The furniture, group by group: how each piece looks, its symbol on a plan and its size. */
export function Library({ chosen, onChoose, onPeople, onClose }: { chosen: Id | null; onChoose(model: Model): void; onPeople(): void; onClose(): void }) {
  const [group, setGroup] = useState(models.find(({ id }) => id === chosen)?.group ?? GROUPS[0]!)
  return (
    <aside className="draft-library" aria-label="Meubles">
      <header>
        <h2>Meubles</h2>
        <button type="button" className="icon-button" aria-label="Fermer les meubles" onClick={onClose}><Icon name="close" /></button>
      </header>
      <div className="draft-groups" role="group" aria-label="Pièces">
        {GROUPS.map((name) => <button key={name} type="button" aria-pressed={name === group} onClick={() => setGroup(name)}>{name}</button>)}
        <button type="button" onClick={onPeople}>Personnes</button>
      </div>
      <ul key={group}>
        {models.filter((model) => model.group === group).map((model) => (
          <li key={model.id}>
            <button type="button" aria-pressed={model.id === chosen} onClick={() => onChoose(model)}>
              <span className="draft-pictures"><ModelPicture model={model} /><ModelSymbol model={model} /></span>
              <span>{model.name}</span>
              <small>{decimal(model.size[0])} × {decimal(model.size[1])} m</small>
            </button>
          </li>
        ))}
      </ul>
    </aside>
  )
}
