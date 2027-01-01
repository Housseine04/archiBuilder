import type { Id, Room } from '../../core/types'
import type { RoomShape } from '../../plan'
import { common, setAll } from '../panels/common'
import { useRefusal } from '../parts/refusal'
import type { Detail } from './detail'
import { pierce, togetherWith, unpierced } from './void-floor'
import './details.css'

const USES: ReadonlyArray<{ use: Room['use']; name: string; picture: React.ReactNode }> = [
  { use: 'interior', name: 'Intérieur', picture: <><path className="is-cut" d="M6 9h36v4H6zM6 35h36v4H6zM6 13h4v22H6zM38 13h4v22h-4z" /></> },
  { use: 'terrace', name: 'Terrasse', picture: <><path className="is-cut" d="M6 35h36v4H6zM6 9h4v26H6z" /><path d="M38 24v11M28 24v11M18 24v11M13 24h28" /></> },
  { use: 'void', name: 'Vide', picture: <><path className="is-cut" d="M4 9h9v30H4zM35 9h9v30h-9z" /><path className="is-dashed" d="m13 9 22 30M35 9 13 39" /></> },
]

interface RoomUseProps extends Detail<Room> {
  /** The places of the rooms, as they are calculated. */
  rooms: ReadonlyMap<Id, RoomShape>
}

/** What a place is: a room, a terrace, or the open part of a double height and of a duct. */
export function RoomUse({ project, elements, run, rooms }: RoomUseProps) {
  const { tell, refusal } = useRefusal()
  const use = common(elements, (room) => room.use)?.value ?? null
  return (
    <>
      <div className="role-tiles is-uses" role="group" aria-label="Usage">
        {USES.map((one) => (
          <button key={one.use} type="button" aria-pressed={one.use === use} onClick={() => tell(run(`Usage : ${one.name.toLowerCase()}`, setAll('elements', elements, ['use'], one.use)))}>
            <svg viewBox="0 0 48 48" aria-hidden="true">{one.picture}</svg>
            <span>{one.name}</span>
          </button>
        ))}
      </div>
      {refusal}
      {use === 'void' && <p className="note is-quiet">Un vide sur l'étage du dessous, ou une gaine entre ses murs. Il a un nom et un contour, et aucune surface.</p>}
      {use === 'void' && elements.length === 1 && <VoidFloor project={project} run={run} room={elements[0]} shape={rooms.get(elements[0].id)} />}
    </>
  )
}

/** A void needs a hole in the floor: it can be made from the walls around it. */
function VoidFloor({ project, run, room, shape }: Pick<Detail, 'project' | 'run'> & { room: Room; shape: RoomShape | undefined }) {
  const { tell, refusal } = useRefusal()
  if (!shape?.boundary) return null
  const slabs = unpierced(project, room)
  if (slabs.length === 0) return null
  return togetherWith(project, room, shape.boundary) ? (
    <p className="incomplete">Rien ne sépare encore ce vide du plancher de la pièce : tracez le vide dans la dalle, sur le plan.</p>
  ) : (
    <>
      <p className="note is-quiet">Le plancher passe encore au travers.</p>
      <button type="button" className="button is-wide" onClick={() => tell(run('Vide dans le plancher', pierce(slabs, shape.boundary!)))}>Ouvrir le plancher entre ses murs</button>
      {refusal}
    </>
  )
}
