import { useMemo, useState } from 'react'
import { elementNames } from '../../core/french'
import type { NotYet } from '../../draw'
import { useDesk, useStage, useWorkshop } from '../context'
import { fileOf } from '../export/deliver'
import { ImageDialog } from '../export/image-dialog'
import { sheetPng } from '../export/png'
import { SetDialog } from '../export/set-dialog'
import { useExport } from '../export/working'
import { typeset } from '../number'
import { AddDrawing, EditDrawing } from '../panels/in-plans'
import { Dialog } from '../parts/dialog'
import { Icon } from '../parts/icons'
import type { Sheet } from '../worker/messages'
import { isIncomplete, SettingsForm } from './settings-form'
import { SheetView } from './sheet-view'
import { groupsOf, useSheets, type DrawingId, type Known } from './sheets'
import { StyleView } from './style-view'

type Asked = 'settings' | 'set' | 'image' | null

export function Plans() {
  const [chosen, setChosen] = useState<DrawingId | null>(null)
  const [isStyling, setIsStyling] = useState(false)
  return isStyling && chosen !== null
    ? <StyleView from={chosen} onClose={() => setIsStyling(false)} />
    : <Drawings chosen={chosen} setChosen={setChosen} onStyle={(open) => { setChosen(open); setIsStyling(true) }} />
}

interface DrawingsProps {
  chosen: DrawingId | null
  setChosen(id: DrawingId): void
  /** Opens the style of the drawings, beside the one that is open. */
  onStyle(open: DrawingId): void
}

function Drawings({ chosen, setChosen, onStyle }: DrawingsProps) {
  const { desk, stage } = useWorkshop()
  const project = useDesk((state) => state.project)
  const isShown = useStage((state) => state.picture === 'shown')
  const groups = useMemo(() => groupsOf(project), [project])
  /** On a phone the list and the sheet take turns. */
  const [isReading, setIsReading] = useState(false)
  const [asked, setAsked] = useState<Asked>(null)
  const { run, view } = useExport()

  const all = groups.flatMap(({ ids }) => ids)
  const open = chosen !== null && all.includes(chosen) ? chosen : (all[0] ?? 'plan:')
  const sheets = useSheets(groups, open)
  const known = sheets.get(open)

  const exportModel = () => run('Export du modèle', async () => {
    const elements = stage.allIncomplete().flatMap((id) => project.elements[id] ?? [])
    return { files: [fileOf(project.name, 'Modèle', 'glb', await stage.glb())], left: elements.length > 0 ? [elementNames(project, elements)] : [] }
  })

  return (
    <div className={`plans${isReading ? ' is-reading' : ''}`}>
      <nav className="drawings" aria-label="Dessins">
        <button type="button" className="button is-main" disabled={isIncomplete(project.settings)} onClick={() => setAsked('set')}>Tout exporter</button>
        <button type="button" className="link" onClick={() => setAsked('settings')}>Format et échelles</button>
        <button type="button" className="link" disabled={isIncomplete(project.settings) || all.length === 0} onClick={() => onStyle(open)}>Style des dessins</button>
        {groups.map(({ name, ids }) => (
          <section key={name}>
            <h3>{name}</h3>
            <ul>
              {ids.map((id) => (
                <li key={id}>
                  <button type="button" className="drawing" aria-current={id === open} onClick={() => { setChosen(id); setIsReading(true) }}>
                    <Preview known={sheets.get(id)} />
                    <Name known={sheets.get(id)} />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <AddDrawing onAdded={setChosen} />
        <h3>Vue 3D</h3>
        <ul className="rows">
          <li><button type="button" disabled={!isShown} onClick={() => setAsked('image')}>Image de la vue</button></li>
          <li><button type="button" disabled={!isShown} onClick={() => void exportModel()}>Modèle GLB</button></li>
        </ul>
      </nav>
      <section className="reading">
        {isIncomplete(project.settings)
          ? <div className="before"><h2>Avant de dessiner</h2><SettingsForm /></div>
          : (
            <>
              <header>
                <button type="button" className="icon-button reading-back" aria-label="Tous les dessins" onClick={() => setIsReading(false)}><Icon name="back" /></button>
                {known && <Name known={known} />}
                <EditDrawing key={open} drawing={open} />
                {known && 'sheet' in known && <SheetExports sheet={known.sheet} onExport={run} projectName={project.name} ask={desk.ask} />}
              </header>
              {known && ('sheet' in known ? <SheetView {...known} /> : <Missing {...known} onSettings={() => setAsked('settings')} />)}
            </>
          )}
      </section>
      {asked === 'settings' && <Dialog title="Format et échelles" onClose={() => setAsked(null)}><SettingsForm onDone={() => setAsked(null)} /></Dialog>}
      {asked === 'set' && <SetDialog onClose={() => setAsked(null)} />}
      {asked === 'image' && <ImageDialog onClose={() => setAsked(null)} />}
      {view}
    </div>
  )
}

/** The drawing without the column of its sheet. So small, its lines are too pale: it is laid three times over itself. */
const Preview = ({ known }: { known: Known | undefined }) =>
  <span className="preview" style={known && 'url' in known ? { backgroundImage: Array(3).fill(`url(${known.url})`).join() } : {}} />

function Name({ known }: { known: Known | undefined }) {
  if (!known) return <span className="drawing-name" />
  return 'sheet' in known
    ? <span className="drawing-name">{known.sheet.title}<small>1:{known.sheet.scale}</small></span>
    : <span className="drawing-name">{known.title}<small>À compléter</small></span>
}

function Missing({ missing, onSettings }: NotYet & { onSettings(): void }) {
  return (
    <div className="before">
      {missing.map((text) => <p key={text}>{typeset(text)}</p>)}
      <button type="button" className="button" onClick={onSettings}>Format et échelles</button>
    </div>
  )
}

interface SheetExportsProps {
  sheet: Sheet
  projectName: string
  ask: ReturnType<typeof useWorkshop>['desk']['ask']
  onExport: ReturnType<typeof useExport>['run']
}

function SheetExports({ sheet, projectName, ask, onExport }: SheetExportsProps) {
  const pdf = () => onExport('Export du PDF', async () => {
    const { pdf, left } = await ask('pdf', { drawings: [sheet.id], pictures: [] })
    return { files: pdf ? [fileOf(projectName, sheet.title, 'pdf', pdf as Uint8Array<ArrayBuffer>)] : [], left: left.flatMap(({ missing }) => missing) }
  })
  const svg = () => onExport('Export du SVG', async () => ({ files: [fileOf(projectName, sheet.title, 'svg', sheet.svg)] }))
  const png = () => onExport("Calcul de l'image", async (work) => ({ files: [fileOf(projectName, sheet.title, 'png', await sheetPng(sheet, work))] }))
  return (
    <div className="exports" role="group" aria-label="Exporter ce dessin">
      <Icon name="export" />
      <button type="button" onClick={() => void pdf()}>PDF</button>
      <button type="button" onClick={() => void svg()}>SVG</button>
      <button type="button" onClick={() => void png()}>PNG</button>
    </div>
  )
}
