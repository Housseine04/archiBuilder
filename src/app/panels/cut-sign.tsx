import { useStage, useWorkshop } from '../context'
import { Icon } from '../parts/icons'
import { cutText } from './view-commands'

/** Over the picture, as long as a cut takes a part of the building away. A touch gives it back. */
export function CutSign() {
  const { stage } = useWorkshop()
  const cut = useStage((state) => (state.mode === 'maquette' && state.extent !== null ? state.display.cut : null))
  return cut && (
    <button type="button" className="cut-sign" aria-label={`${cutText(cut)} : l'enlever`} onClick={() => stage.show({ cut: null })}>
      {cutText(cut)}<Icon name="close" />
    </button>
  )
}
