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

/** Whether the drawings are a version to be shown. The drawing beside it follows at once. */
export function PresentationSwitch({ project, run }: { project: Project; run: Run }) {
  const { tell, refusal } = useRefusal()
  const isOn = project.settings.style?.presentation ?? false
  return (
    <section className="version">
      <Switch label="Version de présentation" isOn={isOn} onChange={(next) => tell(run(next ? 'Version de présentation' : 'Version de travail', presentationCommands(project, next)))} />
      <p className="note is-quiet">{isOn
        ? 'Les dessins ne marquent plus ce qui reste à compléter ou à confirmer. Une seule ligne du cartouche en donne le nombre.'
        : 'Les dessins marquent ce qui reste à compléter et à confirmer, et le cartouche en donne la liste.'}</p>
      {refusal}
    </section>
  )
}
