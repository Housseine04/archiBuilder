import { useState } from 'react'
import { missingForSheets } from '../../draw/missing'
import { space } from '../../draw/sheets'
import { useDesk, useStage, useWorkshop } from '../context'
import { Dialog } from '../parts/dialog'
import { Switch } from '../parts/switch'
import { groupsOf } from '../plans/sheets'
import { credited } from './credit'
import { fileOf } from './deliver'
import { sheetPng } from './png'
import { useExport } from './working'

/** Pixels per millimetre of a 3D view on a sheet: 150 per inch, which is enough for a picture. */
const PICTURE = 150 / 25.4
/** Share of the work that goes to the 3D views, then to the images of the drawings. */
const SHARES = { pictures: 0.5, images: 0.45 }

const STANDARD = [{ title: 'Vue de la rue', view: 'street' }, { title: "Vue d'angle", view: 'corner' }, { title: 'Vue de dessus', view: 'top' }] as const

/** Every drawing and the views of the building, in one file. */
export function SetDialog({ onClose }: { onClose(): void }) {
  const { desk, stage } = useWorkshop()
  const project = useDesk((state) => state.project)
  const saved = useDesk((state) => state.views)
  const isReady = useStage((state) => state.picture === 'shown')
  const [hasImages, setHasImages] = useState(false)
  const { run, view } = useExport(onClose)
  const groups = groupsOf(project)
  const views = [...STANDARD, ...saved.map((one) => ({ title: one.name, view: one }))]
  const { sheetFormat, style } = project.settings

  async function make() {
    const drawings = groups.flatMap(({ ids }) => ids)
    await run('Export de tout le projet', async ({ progress, signal }) => {
      const [across, up] = sheetFormat && missingForSheets(project.settings).length === 0 ? space(sheetFormat, style?.block?.place) : [0, 0]
      const order = { width: Math.round(across * PICTURE), height: Math.round(up * PICTURE), soft: false, signal }
      const images = across > 0 ? await stage.pictures(views.map((one) => one.view), order, (share) => progress(share * SHARES.pictures)) : []
      const pictures = await Promise.all(images.map(async (image, i) => ({ title: views[i]!.title, image: await credited(image, project) })))
      const files: File[] = []
      if (hasImages) {
        files.push(...pictures.map(({ title, image }) => fileOf(project.name, title, 'png', image)))
        for (const [i, id] of drawings.entries()) {
          const sheet = await desk.ask('sheet', { id })
          const at = (share: number) => progress(SHARES.pictures + ((i + share) / drawings.length) * SHARES.images)
          if (!('missing' in sheet)) files.push(fileOf(project.name, sheet.title, 'png', await sheetPng(sheet, { progress: at, signal })))
        }
      }
      signal.throwIfAborted()
      const { pdf, left } = await desk.ask('pdf', { drawings, pictures })
      if (pdf) files.unshift(fileOf(project.name, 'Dossier', 'pdf', pdf as Uint8Array<ArrayBuffer>))
      return { files, left: left.map(({ title, missing }) => `${title} : ${missing.join(' ')}`) }
    })
  }

  const count = (ids: number, one: string, many: string) => `${ids} ${ids > 1 ? many : one}`
  const parts = [...groups.map(({ name, ids }) => count(ids.length, name.toLowerCase().replace(/s$/, ''), name.toLowerCase())), count(views.length, 'vue 3D', 'vues 3D')]
  return view ?? (
    <Dialog title="Tout exporter" onClose={onClose}>
      <p>Un PDF{sheetFormat ? ` en ${sheetFormat}` : ''} : {parts.join(', ')}.</p>
      <Switch label="Aussi en images PNG" isOn={hasImages} onChange={setHasImages} />
      <div className="dialog-buttons">
        <button type="button" className="button" onClick={onClose}>Fermer</button>
        <button type="button" className="button is-main" disabled={!isReady} onClick={() => void make()}>Exporter</button>
      </div>
    </Dialog>
  )
}
