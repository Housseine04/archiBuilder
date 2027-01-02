import { useEffect, useState } from 'react'
import { list, quoted } from '../../core/french'
import type { Id } from '../../core/types'
import { openCabinet } from '../../sheets/cabinet'
import { hasPictures, MOST } from '../../sheets/packing'
import { extractStore } from '../around/extract-store'
import { deviceExtracts, onlineExtracts } from '../around/extracts'
import { useDesk, useWorkshop } from '../context'
import { deliver } from '../export/deliver'
import type { Kept } from '../keep'
import { typeset } from '../number'
import { sizeText } from '../online/size'
import { Dialog } from '../parts/dialog'
import { useSheetsSide } from '../sheets/own'
import type { Shelf } from '../shelf'
import { copiesOf, noteCopied, type Named } from './actions'
import { wholeCopy } from './file'

/** Of projects of this device. */
export function CopyKept({ shelf, all, onClose }: { shelf: Shelf; all: readonly Kept[]; onClose(): void }) {
  const [cabinet] = useState(openCabinet)
  const [copies] = useState(() => copiesOf(all))
  const [maps] = useState(() => (at: number, extract: Id) => deviceExtracts(extractStore, all[at]!.id).read(extract))
  return <CopyDialog copies={copies} get={cabinet.get} maps={maps} isOnline={false} onSaved={() => noteCopied(shelf, all)} onClose={onClose} />
}

/** Of the open project, when it is online. */
export function CopyOpen({ onClose }: { onClose(): void }) {
  const { desk, online: { files }, line } = useWorkshop()
  const { online } = useSheetsSide()
  const name = useDesk(({ project }) => project.name)
  const [copies] = useState(() => { const { project, views } = desk.state.get(); return [{ name, project, views }] })
  const [maps] = useState(() => (_: number, extract: Id) => onlineExtracts(files, line!.id).read(extract))
  return online && <CopyDialog copies={copies} get={online.get} maps={maps} isOnline onSaved={() => undefined} onClose={onClose} />
}

interface CopyDialogProps {
  copies: readonly Named[]
  get(id: Id): Promise<Blob | null>
  /** The maps of the surroundings of one of them, by its place in the list. */
  maps(at: number, extract: Id): Promise<Blob | undefined>
  isOnline: boolean
  onSaved(): void
  onClose(): void
}

interface Ready {
  files: File[]
  /** The sheets that left their picture behind, by the reason. */
  heavy: string[]
  absent: string[]
  /** The projects whose maps are not in their file. */
  unmapped: string[]
  hasSheets: boolean
  hasPictures: boolean
  hasMaps: boolean
}

/** Gets the files ready with the pictures of their sheets and the maps of their surroundings, and says what they do not hold. Safari shares them on the touch that follows. */
function CopyDialog({ copies, get, maps, isOnline, onSaved, onClose }: CopyDialogProps) {
  const [ready, setReady] = useState<Ready | null>(null)

  useEffect(() => {
    let isOver = false
    void (async () => {
      const made: Ready = { files: [], heavy: [], absent: [], unmapped: [], hasSheets: false, hasPictures: false, hasMaps: false }
      for (const [at, copy] of copies.entries()) {
        if (isOver) return
        const whole = await wholeCopy(copy.name, copy, { get, maps: (extract) => maps(at, extract) })
        made.files.push(whole.file)
        made.hasSheets ||= hasPictures(copy.project.sheets)
        made.hasPictures ||= whole.hasPictures
        made.hasMaps ||= whole.hasMaps
        if (whole.lacksMaps) made.unmapped.push(quoted(copy.name))
        for (const { name, why } of whole.missing) made[why].push(quoted(name))
      }
      if (!isOver) setReady(made)
    })()
    return () => { isOver = true }
  }, [copies, get, maps])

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
        : <p role="status">Les images des feuilles et les cartes des alentours sont ajoutées à la copie…</p>}
      <div className="dialog-buttons">
        <button type="button" className="button" onClick={onClose}>Annuler</button>
        <button type="button" className="button is-main" disabled={!ready} onClick={() => void save()}>Enregistrer</button>
      </div>
    </Dialog>
  )
}

function Contents({ ready: { files, heavy, absent, unmapped, hasSheets, hasPictures, hasMaps }, isOne, isOnline }: { ready: Ready; isOne: boolean; isOnline: boolean }) {
  const weight = sizeText(files.reduce((sum, { size }) => sum + size, 0))
  const isWhole = heavy.length + absent.length === 0
  const many = (names: string[]) => names.length > 1
  const pictures = !hasSheets ? '' : isWhole ? 'toutes les images des feuilles' : hasPictures ? 'les images des feuilles, sauf celles-ci' : ''
  const held = [...(hasMaps ? ['les cartes des alentours'] : []), ...(pictures ? [pictures] : [])].join(' et ')
  return (
    <>
      <p>{typeset(`${isOne ? 'Un fichier' : `${files.length} fichiers`} de ${weight}${held ? `, avec ${held}` : ''}${hasSheets && !pictures ? ', sans les images des feuilles' : ''}.`)}</p>
      {heavy.length > 0 && (
        <div className="incomplete"><p>{typeset(`${list(heavy)} : ${many(heavy) ? 'leurs images ne sont pas' : "son image n'est pas"} dans la copie, qui dépasserait ${sizeText(MOST)}. ${isOnline ? '« Télécharger une copie complète », dans la liste des projets, les contient toutes.' : `Gardez aussi ${many(heavy) ? 'les fichiers' : 'le fichier'} d'origine.`}`)}</p></div>
      )}
      {absent.length > 0 && (
        <div className="incomplete"><p>{typeset(`${list(absent)} : ${many(absent) ? 'leurs images ne sont pas dans la copie, car elles ne sont pas' : "son image n'est pas dans la copie, car elle n'est pas"} sur cet appareil${isOnline ? ', ou la connexion manque' : ''}.`)}</p></div>
      )}
      {hasSheets && !isWhole && <p>Les cotes relevées sur ces feuilles sont dans la copie.</p>}
      {unmapped.length > 0 && (
        <div className="incomplete"><p>{typeset(`${isOne ? 'Les cartes des alentours ne sont pas dans la copie' : `${list(unmapped)} : les cartes des alentours ne sont pas dans la copie`}, car elles ne sont pas sur cet appareil${isOnline ? ', ou la connexion manque' : ''}. La position du bâtiment et vos corrections y sont : il suffira de choisir à nouveau le lieu.`)}</p></div>
      )}
    </>
  )
}
