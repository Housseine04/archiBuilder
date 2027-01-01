import type { Choices } from '../../edit/types'
import { ROOM_USES } from '../options'
import { ToggleSlot, Slot } from './fields'

/** Names that need no keyboard. Any other one can be written. */
const NAMES = ['Entrée', 'Séjour', 'Salle à manger', 'Cuisine', 'Chambre', 'Salle de bains', 'WC', 'Bureau', 'Dégagement', 'Cellier', 'Cave']
/** The open part of a double height, and a duct. */
const VOIDS = ['Double hauteur', 'Gaine']

export function RoomChoices({ room, onChange }: { room: Choices['room']; onChange(room: Choices['room']): void }) {
  return (
    <>
      <Slot label="Nom" isOpen={room.name.trim() === ''}>
        <input
          type="text" autoComplete="off" enterKeyHint="done" placeholder="à préciser" value={room.name}
          onChange={(event) => onChange({ ...room, name: event.target.value })}
          onKeyDown={(event) => { if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur() }}
        />
      </Slot>
      <ToggleSlot label="Usage" options={ROOM_USES} value={room.use} onChange={(use) => onChange({ ...room, use })} />
      <div className="draft-names" role="group" aria-label="Noms usuels">
        {(room.use === 'void' ? VOIDS : NAMES).map((name) => <button key={name} type="button" aria-pressed={name === room.name} onClick={() => onChange({ ...room, name })}>{name}</button>)}
      </div>
    </>
  )
}
