import { useState } from 'react'
import { list, quoted } from '../../core/french'
import { CROQUIS } from '../../croquis/titles'
import { missingForSheets } from '../../draw/missing'
import { space } from '../../draw/sheets'
import { useDesk, useStage, useWorkshop } from '../context'
import { typeset } from '../number'
import { Dialog } from '../parts/dialog'
import { Switch } from '../parts/switch'
import { groupsOf } from '../plans/sheets'
import { contentsOf, useMade, type Contents } from './contents'
import { fileOf } from './deliver'
import { sheetPng } from './png'
import { Left, useExport } from './working'

/** Pixels per millimetre of a 3D view on a sheet: 150 per inch, which is enough for a picture. */
const PICTURE = 150 / 25.4
/** Share of the work that goes to the 3D views, then to the images of the drawings. */
const SHARES = { pictures: 0.5, images: 0.45 }

const STANDARD = [{ title: 'Vue de la rue', view: 'street' }, { title: "Vue d'angle", view: 'corner' }, { title: 'Vue de dessus', view: 'top' }] as const

/** Every drawing, the views of the building and its croquis, in one file. */
export function SetDialog({ absent, onClose }: { /** The titles of the drawings that are not complete yet. */ absent: readonly string[]; onClose(): void }) {
  const workshop = useWorkshop()
  const { desk, stage } = workshop
  const project = useDesk((state) => state.project)
  const saved = useDesk((state) => state.views)
  const isReady = useStage((state) => state.picture === 'shown')
<<<<<<< ours
  const hasVolume = useStage((state) => state.extent !== null)
=======
  /** As long as nothing has a volume, a croquis is an empty sheet. */
  const croquis = useStage((state) => state.extent !== null) ? CROQUIS : []
>>>>>>> theirs
  const [hasImages, setHasImages] = useState(false)
  const { run, view } = useExport(onClose)
  const groups = groupsOf(project)
  const views = hasVolume ? [...STANDARD, ...saved.map((one) => ({ title: one.name, view: one }))] : []
  const made = useMade(groups)
  const contents = made && contentsOf(groups, made, views.length, hasVolume)
  const { sheetFormat, style } = project.settings

  async function make({ drawings }: Contents) {
    await run('Export de tout le projet', async ({ progress, signal }) => {
      // Before the views, which show the surroundings too.
      const neighbours = await (await import('../croquis/neighbours')).neighboursReady(workshop)
      const [across, up] = sheetFormat && missingForSheets(project.settings).length === 0 ? space(sheetFormat, style?.block?.place) : [0, 0]
      const order = { width: Math.round(across * PICTURE), height: Math.round(up * PICTURE), soft: false, signal }
      const images = across > 0 ? await stage.pictures(views.map((one) => one.view), order, (share) => progress(share * SHARES.pictures)) : []
      const pictures = images.map((image, i) => ({ title: views[i]!.title, image }))
      const files: File[] = []
      if (hasImages) {
        files.push(...pictures.map(({ title, image }) => fileOf(project.name, title, 'png', image)))
        const { wholeSvg } = await import('../../croquis/svg')
        const sheets = [
          ...drawings.map((id) => () => desk.ask('sheet', { id })),
          ...croquis.map((id) => async () => {
            const sheet = await desk.ask('croquis', { id, neighbours })
            return { ...sheet, title: `Croquis - ${sheet.title}`, svg: wholeSvg(sheet) }
          }),
        ]
        for (const [i, ask] of sheets.entries()) {
          const sheet = await ask()
          const at = (share: number) => progress(SHARES.pictures + ((i + share) / sheets.length) * SHARES.images)
          if ('svg' in sheet && across > 0) files.push(fileOf(project.name, sheet.title, 'png', await sheetPng(sheet, { progress: at, signal })))
        }
      }
      signal.throwIfAborted()
<<<<<<< ours
      const { pdf } = await desk.ask('pdf', { drawings, pictures })
=======
      const { pdf, left } = await desk.ask('pdf', { drawings, pictures, croquis: { ids: croquis, neighbours } })
>>>>>>> theirs
      if (pdf) files.unshift(fileOf(project.name, 'Dossier', 'pdf', pdf as Uint8Array<ArrayBuffer>))
      return { files }
    })
  }

<<<<<<< ours
  return view ?? (
    <Dialog title="Tout exporter" onClose={onClose}>
      {!contents && <p role="status">Dessins en cours</p>}
      {contents && <p>{contents.words === '' ? "Rien ne peut encore être exporté." : `Un PDF${sheetFormat ? ` en\u00a0${sheetFormat}` : ''}\u00a0: ${contents.words.replace(/(?<!,) /g, '\u00a0')}.`}</p>}
      {contents && contents.left.length > 0 && <Left title="Absent du PDF :" texts={contents.left} />}
=======
  const count = (ids: number, one: string, many: string) => `${ids} ${ids > 1 ? many : one}`
  const parts = [...groups.map(({ name, ids }) => count(ids.length, name.toLowerCase().replace(/s$/, ''), name.toLowerCase())), count(views.length, 'vue 3D', 'vues 3D'), ...(croquis.length > 0 ? [count(croquis.length, 'croquis', 'croquis')] : [])]
  return view ?? (
    <Dialog title="Tout exporter" onClose={onClose}>
      <p>Un PDF{sheetFormat ? ` en ${sheetFormat}` : ''} : {parts.join(', ')}.</p>
      {absent.length > 0 && <p className="incomplete">{typeset(`À compléter, et donc ${absent.length > 1 ? 'absents' : 'absent'} du PDF : ${list(absent.map(quoted))}.`)}</p>}
>>>>>>> theirs
      <Switch label="Aussi en images PNG" isOn={hasImages} onChange={setHasImages} />
      <div className="dialog-buttons">
        <button type="button" className="button" onClick={onClose}>Fermer</button>
        <button type="button" className="button is-main" disabled={!isReady || !contents?.words} onClick={() => void make(contents!)}>Exporter</button>
      </div>
    </Dialog>
  )
}
