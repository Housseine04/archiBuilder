import { useRef } from 'react'
import type { Id } from '../../core/types'
import { people, type PersonChoice } from '../../library'
import { withPosture } from './choice'
import { PersonFields } from './fields'
import { PersonPicture } from './picture'
import './people.css'

interface PeopleChooserProps {
  /** Who will be placed next. Null while nobody is chosen. */
  choice: PersonChoice | null
  /** People that the architect keeps for every project. */
  kept: ReadonlyArray<{ id: Id; name: string; choice: PersonChoice }>
  onChoose(choice: PersonChoice): void
  /** What can be done with who is chosen. */
  children: React.ReactNode
}

/** The people of the library: the posture first, then who it is. */
export function PeopleChooser({ choice, kept, onChoose, children }: PeopleChooserProps) {
  const own = useRef<HTMLElement>(null)
  const chosen = people.find(({ id }) => id === choice?.model)
  const take = (next: PersonChoice) => {
    onChoose(next)
    // Who is chosen stands above the postures.
    requestAnimationFrame(() => own.current?.scrollIntoView({ block: 'start' }))
  }
  const isChosen = ({ model, variant, colour }: PersonChoice) => model === choice?.model && variant === choice.variant && colour === choice.colour
  return (
    <>
      {choice && chosen && (
        <section className="people-chosen" ref={own}>
          <PersonPicture {...choice} />
          <h3>{chosen.name}</h3>
          {children}
          <PersonFields choice={choice} onChange={onChoose} />
        </section>
      )}
      {kept.length > 0 && (
        <>
          <h3>Ma bibliothèque</h3>
          <ul className="people-list">
            {kept.map(({ id, name, choice: one }) => <Tile key={id} choice={one} name={name} isChosen={isChosen(one)} onChoose={() => take(one)} />)}
          </ul>
        </>
      )}
      <h3>Postures</h3>
      <ul className="people-list">
        {people.map(({ id, name }) => <Tile key={id} choice={{ model: id }} name={name} isChosen={id === choice?.model} onChoose={() => take(withPosture(choice, id))} />)}
      </ul>
    </>
  )
}

const Tile = ({ choice, name, isChosen, onChoose }: { choice: PersonChoice; name: string; isChosen: boolean; onChoose(): void }) => (
  <li>
    <button type="button" aria-pressed={isChosen} onClick={onChoose}>
      <PersonPicture {...choice} />
      <span>{name}</span>
    </button>
  </li>
)
