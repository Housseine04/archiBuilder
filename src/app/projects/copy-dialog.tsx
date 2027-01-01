import { useEffect, useState } from 'react'
import { list, quoted } from '../../core/french'
import type { Id } from '../../core/types'
import { openCabinet } from '../../sheets/cabinet'
import { MOST, pack } from '../../sheets/packing'
import { useDesk, useWorkshop } from '../context'
import { deliver } from '../export/deliver'
import type { Kept } from '../keep'
import { typeset } from '../number'
import { sizeText } from '../online/size'
import { Dialog } from '../parts/dialog'
import { useSheetsSide } from '../sheets/own'
import type { Shelf } from '../shelf'
import { copiesOf, noteCopied, type Named } from './actions'
import { copyOf } from './file'

/** Of projects of this device. */
export function CopyKept({ shelf, all, onClose }: { shelf: Shelf; all: readonly Kept[]; onClose(): void }) {
  const [cabinet] = useState(openCabinet)
  const [copies] = useState(() => copiesOf(all))
  return <CopyDialog copies={copies} get={cabinet.get} isOnline={false} onSaved={() => noteCopied(shelf, all)} onClose={onClose} />
}

/** Of the open project, when it is online. */
export function CopyOpen({ onClose }: { onClose(): void }) {
  const { desk } = useWorkshop()
  const { online } = useSheetsSide()
  const name = useDesk(({ project }) => project.name)
  const [copies] = useState(() => { const { project, views } = desk.state.get(); return [{ name, project, views }] })
  return online && <CopyDialog copies={copies} get={online.get} isOnline onSaved={() => undefined} onClose={onClose} />
}

interface CopyDialogProps {
  copies: readonly Named[]
  get(id: Id): Promise<Blob | null>
  isOnline: boolean
  onSaved(): void
  onClose(): void
}

interface Ready {
  files: File[]
  /** The sheets that left their picture behind, by the reason. */
  heavy: string[]
  absent: string[]
  hasPictures: boolean
}

/** Gets the files ready with the pictures of their sheets, and says what they do not hold. Safari shares them on the touch that follows. */
function CopyDialog({ copies, get, isOnline, onSaved, onClose }: CopyDialogProps) {
  const [ready, setReady] = useState<Ready | null>(null)

  useEffect(() => {
    let isOver = false
    void (async () => {
      const made: Ready = { files: [], heavy: [], absent: [], hasPictures: false }
      for (const copy of copies) {
        if (isOver) return
        const { files, missing } = await pack(copy.project.sheets, get)
        made.files.push(copyOf(copy.name, copy, new Date(), files))
        made.hasPictures ||= files.length > 0
        for (const { name, why } of missing) made[why].push(quoted(name))
      }
      if (!isOver) setReady(made)
    })()
    return () => { isOver = true }
  }, [copies, get])

  async function save() {
    const result = await deliver(ready!.files)
    if (result === 'done') onSaved()
    if (result !== 'late') onClose()
  }

  const isOne = copies.length === 1
  return (
    <Dialog title={isOne ? 'Enregistrer une copie' : 'Enregistrer les copies'} onClose={onClose}>
      {ready
        ? <Contents ready={ready} isOne={isOne} isOnline={isOnline} />
        : <p role="status">Les images des feuilles sont ajoutées à la copie…</p>}
      <div className="dialog-buttons">
        <button type="button" className="button" onClick={onClose}>Annuler</button>
        <button type="button" className="button is-main" disabled={!ready} onClick={() => void save()}>Enregistrer</button>
      </div>
    </Dialog>
  )
}

function Contents({ ready: { files, heavy, absent, hasPictures }, isOne, isOnline }: { ready: Ready; isOne: boolean; isOnline: boolean }) {
  const weight = sizeText(files.reduce((sum, { size }) => sum + size, 0))
  const isWhole = heavy.length + absent.length === 0
  const many = (names: string[]) => names.length > 1
  return (
    <>
      <p>{typeset(`${isOne ? 'Un fichier' : `${files.length} fichiers`} de ${weight}, ${isWhole ? 'avec toutes les images' : hasPictures ? 'avec les images' : 'sans les images'} des feuilles${isWhole || !hasPictures ? '' : ', sauf celles-ci'}.`)}</p>
      {heavy.length > 0 && (
        <div className="incomplete"><p>{typeset(`${list(heavy)} : ${many(heavy) ? 'leurs images ne sont pas' : "son image n'est pas"} dans la copie, qui dépasserait ${sizeText(MOST)}. ${isOnline ? '« Télécharger une copie complète », dans la liste des projets, les contient toutes.' : `Gardez aussi ${many(heavy) ? 'les fichiers' : 'le fichier'} d'origine.`}`)}</p></div>
      )}
      {absent.length > 0 && (
        <div className="incomplete"><p>{typeset(`${list(absent)} : ${many(absent) ? 'leurs images ne sont pas dans la copie, car elles ne sont pas' : "son image n'est pas dans la copie, car elle n'est pas"} sur cet appareil${isOnline ? ', ou la connexion manque' : ''}.`)}</p></div>
      )}
      {!isWhole && <p>Les cotes relevées sur ces feuilles sont dans la copie.</p>}
    </>
  )
}
