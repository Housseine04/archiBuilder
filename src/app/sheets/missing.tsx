import type { Sheet } from '../../core/types'
import { typeset } from '../number'
import { useRefusal } from '../parts/refusal'
import type { Drawer } from './drawer'

/** In the place of a picture that this device does not have. Only the same file fits: what was read on it has its places there. */
export function Missing({ sheet: { file }, sheet, drawer, onRestored }: { sheet: Sheet; drawer: Drawer; onRestored(): void }) {
  const { tell, refusal } = useRefusal()

  async function take(chosen: File | undefined) {
    if (!chosen) return
    try {
      if (await drawer.restore(sheet, chosen)) onRestored()
      else tell(`Ce fichier est différent de celui qui a été ajouté, « ${file!.name} ». Une autre photo s'ajoute comme une nouvelle feuille.`)
    } catch (error) {
      tell((error as Error).message)
    }
  }

  return (
    <div className="sheets-state">
      <p>{typeset("L'image de cette feuille n'est pas sur cet appareil. Ses cotes sont gardées dans le projet.")}</p>
      {file && <label className="button">{typeset(`Retrouver « ${file.name} »`)}<input type="file" onChange={(event) => { void take(event.target.files?.[0]); event.target.value = '' }} /></label>}
      {refusal}
    </div>
  )
}
