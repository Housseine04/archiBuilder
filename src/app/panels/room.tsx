import { squareMetres } from '../../core/french'
import type { Room } from '../../core/types'
import { useDesk, useWorkshop } from '../context'
import { furnishRoom } from '../furnishing'
import { ROOM_USES } from '../options'
import { Choice } from '../parts/choice'
import { useRefusal } from '../parts/refusal'
import { TextField } from '../parts/text-field'
import { common, setAll, type Some } from './common'
import { FinishPicker } from './finish'
import { useRun } from './run'
import { AreaRule } from './settings-link'

/** Its name, its area as it is calculated, and the looks chosen for it. */
export function RoomFields({ rooms }: { rooms: Some<Room> }) {
  const { desk } = useWorkshop()
  const shapes = useDesk((state) => state.rooms)
  const run = useRun()
  const { tell, refusal } = useRefusal()
  const name = common(rooms, (room) => room.name ?? '')
  const use = common(rooms, (room) => room.use)?.value ?? null
  const areas = rooms.map(({ id }) => shapes.get(id)?.area ?? null)
  const area = areas.reduce<number | null>((sum, one) => (sum === null || one === null ? null : sum + one), 0)
  const own = rooms.length > 1 ? 'Ces pièces' : 'Cette pièce'
  const printed = rooms.length === 1 ? rooms[0].printedArea?.value : undefined
  return (
    <section>
      <TextField label="Nom" value={name?.value ?? ''} {...(!name && { placeholder: 'Plusieurs' })} onChange={(text) => run(`Pièce ${text || 'sans nom'}`, setAll('elements', rooms, ['name'], text || null))} />
      <div className="field"><span>Surface{printed !== undefined && <small>Écrite sur la feuille : {squareMetres(printed)}</small>}</span><span>{area === null ? '?' : squareMetres(area)}</span></div>
      <AreaRule />
      <Choice label="Usage" options={ROOM_USES} value={use} onChange={(next) => tell(run(`Usage : ${next === 'terrace' ? 'terrasse' : 'intérieur'}`, setAll('elements', rooms, ['use'], next)))} />
      {rooms.length === 1 && <button type="button" className="button is-wide" onClick={() => void furnishRoom(desk, rooms[0].id).then(tell)}>Meubler la pièce</button>}
      {refusal}
      <FinishPicker label="Sol" elements={rooms} field={['finishes', 'floor']} purpose="floor" own={own} none="Celui du plancher" />
      {use !== 'terrace' && (
        <>
          <FinishPicker label="Murs" elements={rooms} field={['finishes', 'walls']} purpose="inside" own={own} none="Neutres" />
          <FinishPicker label="Plafond" elements={rooms} field={['finishes', 'ceiling']} purpose="inside" own={own} none="Neutre" />
        </>
      )}
    </section>
  )
}
