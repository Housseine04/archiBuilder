import { useDesk, useStage } from '../context'
import { typeset } from '../number'

/** Over the picture: what is not known of the ground that it shows. A touch goes where it can be given. */
export function LandSign({ onOpen }: { onOpen(): void }) {
  const notes = useDesk((state) => state.land?.notes)
  const isSeen = useStage((state) => state.mode === 'maquette' && state.picture === 'shown' && state.extent !== null)
  const [first, ...others] = notes ?? []
  return isSeen && first !== undefined && (
    <button type="button" className="land-sign" onClick={onOpen}>
      <span>{typeset(first)}</span>{others.length > 0 && <b aria-label={`et ${others.length} de plus`}>+{others.length}</b>}
    </button>
  )
}
