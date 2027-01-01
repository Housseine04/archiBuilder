import type { Command, Project } from '../../core/types'
import { Switch } from '../parts/switch'
import { useRefusal } from '../parts/refusal'
import type { Run } from './detail'
import './details.css'

/** Takes every mark of what is open away from the drawings, or puts them back. */
export function presentationCommands({ settings: { style } }: Project, isOn: boolean): Command[] {
  const { presentation: _, ...others } = style ?? {}
  return [{ do: 'settings', field: ['style'], to: isOn ? { ...others, presentation: true } : Object.keys(others).length > 0 ? others : undefined }]
}

/** Whether the drawings are a version to be shown. */
export function PresentationSwitch({ project, run }: { project: Project; run: Run }) {
  const { tell, refusal } = useRefusal()
  const isOn = project.settings.style?.presentation ?? false
  return (
    <>
      <Switch label="Version de présentation" isOn={isOn} onChange={(next) => tell(run(next ? 'Version de présentation' : 'Version de travail', presentationCommands(project, next)))} />
      <div className="sheet-pair" aria-hidden="true">
        <SheetPicture isWorking isCurrent={!isOn} />
        <SheetPicture isWorking={false} isCurrent={isOn} />
      </div>
      <p className="note is-quiet">{isOn
        ? 'Les dessins ne marquent plus ce qui reste à compléter ou à confirmer. Une seule ligne du cartouche en donne le nombre.'
        : 'Les dessins marquent ce qui reste à compléter et à confirmer, et le cartouche en donne la liste.'}</p>
      {refusal}
    </>
  )
}

/** A plan on its sheet, with the marks of a working version or without them. */
function SheetPicture({ isWorking, isCurrent }: { isWorking: boolean; isCurrent: boolean }) {
  return (
    <figure className={isCurrent ? 'is-current' : undefined}>
      <svg viewBox="0 0 150 106">
        <path className="sheet-paper" d="M.5.5h149v105H.5z" />
        <path className="sheet-wall" d="M16 20h76v62H16zM56 20v26M56 60v22" />
        <path className="sheet-gap" d="M28 20h18M92 34v16" />
        {isWorking && <><path className="sheet-open" d="M68 82h16" /><circle className="sheet-mark" cx="76" cy="82" r="6" /><text className="sheet-question" x="76" y="85.4">?</text><path className="sheet-proposed" d="M16 40v22" /></>}
        <path className="sheet-block" d="M106 .5v105M112 12h28M112 18h18" />
        {(isWorking ? [34, 41, 48, 55, 62, 69] : [34]).map((y, i) => <path key={y} className={isWorking ? 'sheet-note' : 'sheet-line'} d={`M112 ${y}h${i % 2 === 0 ? 30 : 22}`} />)}
      </svg>
      <figcaption>{isWorking ? 'Travail' : 'Présentation'}</figcaption>
    </figure>
  )
}
