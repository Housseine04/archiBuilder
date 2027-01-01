import type { CroquisId, Project } from '../../core/types'
import { wholeSvg } from '../../croquis/svg'
import { TITLES } from '../../croquis/titles'
import { fileOf } from '../export/deliver'
import { sheetPng } from '../export/png'
import { useExport } from '../export/working'
import { typeset } from '../number'
import { Icon } from '../parts/icons'
import type { CroquisProps } from './croquis'

interface ExportsProps extends Pick<CroquisProps, 'pdf' | 'sheet'> {
  project: Project
  ids: readonly CroquisId[]
  isReady: boolean
}

/** One croquis or all of them, on the sheets of the project. */
export function Exports({ project, ids, isReady, pdf, sheet }: ExportsProps) {
  const { run, view } = useExport()
  const all = ids.length > 1
  const asPdf = () => run('Export du PDF', async () => {
    const bytes = await pdf(ids)
    return { files: bytes ? [fileOf(project.name, all ? 'Croquis' : TITLES[ids[0]!], 'pdf', bytes as Uint8Array<ArrayBuffer>)] : [] }
  })
  const asSvg = () => run('Export du SVG', async () => {
    const files: File[] = []
    for (const id of ids) files.push(fileOf(project.name, TITLES[id], 'svg', wholeSvg(await sheet(id))))
    return { files }
  })
  const asPng = () => run(all ? 'Calcul des images' : "Calcul de l'image", async ({ progress, signal }) => {
    const files: File[] = []
    for (const [i, id] of ids.entries()) {
      const one = await sheet(id)
      const share = (part: number) => progress((i + part) / ids.length)
      files.push(fileOf(project.name, TITLES[id], 'png', await sheetPng({ ...one, svg: wholeSvg(one) }, { signal, progress: share })))
    }
    return { files }
  })
  return (
    <div className="exports" role="group" aria-label={all ? 'Exporter les six croquis' : 'Exporter ce croquis'}>
      <Icon name="export" />
      <button type="button" disabled={!isReady} onClick={() => void asPdf()}>PDF</button>
      <button type="button" disabled={!isReady} onClick={() => void asSvg()}>SVG</button>
      <button type="button" disabled={!isReady} onClick={() => void asPng()}>PNG</button>
      {view}
    </div>
  )
}

/** What the project has to say before a croquis can be printed. */
export function Lacks({ lacks, onSettings }: { lacks: readonly string[]; onSettings(): void }) {
  if (lacks.length === 0) return null
  return (
    <div className="croquis-lacks">
      <p>Export impossible pour l'instant. {lacks.map(typeset).join(' ')}</p>
      <button type="button" className="link" onClick={onSettings}>Réglages du projet</button>
    </div>
  )
}
