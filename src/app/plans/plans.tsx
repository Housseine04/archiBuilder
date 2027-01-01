import { Suspense, useMemo, useState } from 'react'
import { elementNames } from '../../core/french'
import { missingForSheets } from '../../draw/missing'
import { useDesk, useStage, useWorkshop } from '../context'
import { fileOf } from '../export/deliver'
import { ImageDialog } from '../export/image-dialog'
import { sheetPng } from '../export/png'
import { SetDialog } from '../export/set-dialog'
import { useExport } from '../export/working'
import { AddDrawing, EditDrawing } from '../panels/in-plans'
import { SettingsLink } from '../panels/settings-link'
import { PARTS } from '../part-list'
import { Icon } from '../parts/icons'
import { titlesOf } from '../titles'
import type { Sheet } from '../worker/messages'
import { NoDrawing, NotDrawn, type Ways } from './before'
import { SheetView } from './sheet-view'
import { groupsOf, pictureOf, useSheets, type DrawingId, type Known } from './sheets'
import { StyleView } from './style-view'

type Asked = 'set' | 'image' | null

const TECHNICAL = 'Dessins techniques'
const PAGES = PARTS.flatMap(({ page }) => page ?? [])

/** The drawings at scale, and beside them the pages of other parts. */
export function Plans(ways: Ways) {
  const [open, setOpen] = useState(TECHNICAL)
  const page = PAGES.find(({ name }) => name === open)
  const shown = page ? <Suspense fallback={<p className="loading is-late" role="status">Chargement</p>}><page.View /></Suspense> : <Technical {...ways} />
  if (PAGES.length === 0) return shown
  return (
    <div className="plans-pages">
      <nav className="tabs" aria-label="Plans">
        {[TECHNICAL, ...PAGES.map(({ name }) => name)].map((name) => <button key={name} type="button" aria-current={name === open ? 'page' : undefined} onClick={() => setOpen(name)}>{name}</button>)}
      </nav>
      <div>{shown}</div>
    </div>
  )
}

function Technical(ways: Ways) {
  const [chosen, setChosen] = useState<DrawingId | null>(null)
  const [isStyling, setIsStyling] = useState(false)
  return isStyling && chosen !== null
    ? <StyleView from={chosen} onDraw={ways.onDraw} onClose={() => setIsStyling(false)} />
    : <Drawings {...ways} chosen={chosen} setChosen={setChosen} onStyle={(open) => { setChosen(open); setIsStyling(true) }} />
}

interface DrawingsProps extends Ways {
  chosen: DrawingId | null
  setChosen(id: DrawingId): void
  /** Opens the style of the drawings, beside the one that is open. */
  onStyle(open: DrawingId): void
}

function Drawings({ chosen, setChosen, onStyle, onDraw, onStoreys }: DrawingsProps) {
  const { desk, stage } = useWorkshop()
  const project = useDesk((state) => state.project)
  const isShown = useStage((state) => state.picture === 'shown' && state.extent !== null)
  const groups = useMemo(() => groupsOf(project), [project])
  /** On a phone the list and the sheet take turns. */
  const [isReading, setIsReading] = useState(false)
  const [asked, setAsked] = useState<Asked>(null)
  const { run, view } = useExport()

  const all = groups.flatMap(({ ids }) => ids)
  const open = chosen !== null && all.includes(chosen) ? chosen : (all[0] ?? 'plan:')
  const sheets = useSheets(groups, open)
  const known = sheets.get(open)
  const isReady = all.length > 0 && missingForSheets(project.settings).length === 0

  const exportModel = () => run('Export du modèle', async () => {
    const elements = stage.allIncomplete().flatMap((id) => project.elements[id] ?? [])
    return { files: [fileOf(project.name, 'Modèle', 'glb', await stage.glb(titlesOf(project)))], left: elements.length > 0 ? [elementNames(project, elements)] : [] }
  })

  return (
    <div className={`plans${isReading ? ' is-reading' : ''}`}>
      <nav className="drawings" aria-label="Dessins">
        <button type="button" className="button is-main" disabled={!isReady} onClick={() => setAsked('set')}>Tout exporter</button>
        <SettingsLink>Réglages du projet</SettingsLink>
        <button type="button" className="link" disabled={!isReady} onClick={() => onStyle(open)}>Style des dessins</button>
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
        <h3>Maquette</h3>
        <ul className="rows">
          <li><button type="button" disabled={!isShown} onClick={() => setAsked('image')}>Image de la vue</button></li>
          <li><button type="button" disabled={!isShown} onClick={() => void exportModel()}>Modèle GLB</button></li>
        </ul>
      </nav>
      <section className="reading">
        {all.length === 0 || Object.keys(project.storeys).length === 0
          ? <NoDrawing onDraw={onDraw} onStoreys={onStoreys} />
          : (
            <>
              <header>
                <button type="button" className="icon-button reading-back" aria-label="Tous les dessins" onClick={() => setIsReading(false)}><Icon name="back" /></button>
                {known && <Name known={known} />}
                <EditDrawing key={open} drawing={open} />
                {known && 'sheet' in known && <SheetExports sheet={known.sheet} onExport={run} projectName={project.name} ask={desk.ask} />}
              </header>
              {known && ('sheet' in known ? <SheetView {...known} /> : <NotDrawn {...known} onDraw={onDraw} />)}
            </>
          )}
      </section>
      {asked === 'set' && <SetDialog absent={all.flatMap((id) => absentTitle(sheets.get(id)))} onClose={() => setAsked(null)} />}
      {asked === 'image' && <ImageDialog onClose={() => setAsked(null)} />}
      {view}
    </div>
  )
}

const absentTitle = (known: Known | undefined) => (known && 'missing' in known ? [known.title] : [])

/** The drawing without the column of its sheet. So small, its lines are too pale: it is laid three times over itself. */
function Preview({ known }: { known: Known | undefined }) {
  const picture = known && pictureOf(known)
  if (!picture) return <span className="preview" />
  const { url, sheet: { width, height } } = picture
  return <span className={`preview${'tooLarge' in known ? ' is-bare' : height > width ? ' is-upright' : ''}`} style={{ backgroundImage: Array(3).fill(`url(${url})`).join() }} />
}

function Name({ known }: { known: Known | undefined }) {
  if (!known) return <span className="drawing-name" />
  return 'sheet' in known
    ? <span className="drawing-name">{known.sheet.title}<small>1:{known.sheet.scale}</small></span>
    : <span className="drawing-name">{known.title}<small>{'tooLarge' in known ? `Trop grand pour ${known.tooLarge.format}` : 'À compléter'}</small></span>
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
      <button type="button" onClick={() => void pdf()}>PDF</button>
      <button type="button" onClick={() => void svg()}>SVG</button>
      <button type="button" onClick={() => void png()}>PNG</button>
    </div>
  )
}
