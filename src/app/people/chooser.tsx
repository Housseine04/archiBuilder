import { useRef, useState } from 'react'
import type { Command, Project } from '../../core/types'
import { people, type PersonChoice } from '../../library'
import { Icon } from '../parts/icons'
import { useRefusal } from '../parts/refusal'
import { withPosture } from './choice'
import { enliven } from './enliven'
import { PersonFields } from './fields'
import { PersonPicture } from './picture'
import './people.css'

const NOBODY = "Personne à ajouter. Il faut une entrée, un séjour, une salle à manger ou une terrasse, avec de la place libre, où il n'y a encore personne."

interface PeopleChooserProps {
  project: Project
  /** Who will be placed next. Null while nobody is chosen. */
  choice: PersonChoice | null
  onChoose(choice: PersonChoice): void
  /** « Animer la scène », as one step to undo. Says in the words of the core why it was refused, or null. */
  onScene(scene: { label: string; commands: Command[] }): string | null
  onClose(): void
}

/** The people of the library: the posture first, then who it is. */
export function PeopleChooser({ project, choice, onChoose, onScene, onClose }: PeopleChooserProps) {
  const { tell, refusal } = useRefusal()
  const [isPopulated, setIsPopulated] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const chosen = people.find(({ id }) => id === choice?.model)

  function animate() {
    const scene = enliven(project)
    const reason = scene ? onScene(scene) : NOBODY
    tell(reason)
    setIsPopulated(reason === null)
  }

  return (
    <aside className="people" aria-label="Personnages">
      <header>
        <h2>Personnages</h2>
        <button type="button" className="icon-button" aria-label="Fermer les personnages" onClick={onClose}><Icon name="close" /></button>
      </header>
      <div className="people-list" ref={list}>
        <section className="people-scene">
          <button type="button" className="button" onClick={animate}>Animer la scène</button>
          {refusal || <p className="note is-quiet" role="status">{isPopulated ? 'Quelques personnes sont en place. Annuler les retire toutes.' : "Place quelques personnes dans l'entrée, le séjour et sur la terrasse."}</p>}
        </section>
        {choice && chosen && (
          <section className="people-chosen">
            <PersonPicture {...choice} />
            <h2>{chosen.name}</h2>
            <PersonFields choice={choice} onChange={onChoose} />
          </section>
        )}
        <ul aria-label="Postures">
          {people.map(({ id, name }) => (
            <li key={id}>
              <button
                type="button" aria-pressed={id === choice?.model}
                onClick={() => {
                  onChoose(withPosture(choice, id))
                  list.current?.scrollTo({ top: 0 })
                }}
              >
                <PersonPicture model={id} />
                <span>{name}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  )
}
