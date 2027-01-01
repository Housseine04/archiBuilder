import { metres } from '../../core/french'
import type { SectionLine } from '../../core/types'
import type { Display } from '../../view/types'
import { useDesk, useStage, useWorkshop } from '../context'
import { middleOf, type Box } from '../framing'
import { levelText, typeset } from '../number'
import { Choice } from '../parts/choice'
import { Icon } from '../parts/icons'
import { Slider } from '../parts/slider'
import { AddSection } from './add-section'
import { usePanel } from './pages'
import { sectionPage } from './section'
import { whole } from './view-commands'

type Cut = NonNullable<Display['cut']>
type Vertical = Extract<Cut, { kind: 'vertical' }>

const RAD = Math.PI / 180

/** Half of the building, measured square to the plane. */
const halfOf = ({ min, max }: Box, angle: number) =>
  (Math.abs(Math.cos(angle * RAD)) * (max[0] - min[0]) + Math.abs(Math.sin(angle * RAD)) * (max[1] - min[1])) / 2

/** The plane of a section of the project. The section looks to the left of its line, so its right side is taken away. */
function alongSection({ from, to }: SectionLine, extent: Box): Vertical {
  const angle = whole(Math.atan2(to[1] - from[1], to[0] - from[0]) / RAD - 90)
  const [x, y] = middleOf(extent)
  return { kind: 'vertical', angle, offset: Math.round(((from[0] - x) * Math.cos(angle * RAD) + (from[1] - y) * Math.sin(angle * RAD)) * 100) / 100 }
}

export function CutPanel() {
  const { stage } = useWorkshop()
  const sections = useDesk((state) => state.project.sections)
  const { cut } = useStage((state) => state.display)
  const extent = useStage((state) => state.extent)
  const { open } = usePanel()
  if (!extent) return <p className="note">Rien n'a encore de volume.</p>
  const show = (next: Cut | null) => stage.show({ cut: next })

  function choose(kind: Cut['kind'] | 'none') {
    if (kind === 'none') return show(null)
    if (kind === 'horizontal') return show({ kind, height: Math.round((extent!.min[2] + (extent!.max[2] - extent!.min[2]) * 0.55) * 20) / 20 })
    // What is taken away is on the side of the eyes, so that the inside is seen at once.
    const { position, target } = stage.view()?.camera ?? { position: [0, -1, 0], target: [0, 0, 0] }
    const angle = whole(Math.round(Math.atan2(position[1] - target[1], position[0] - target[0]) / RAD / 90) * 90)
    show({ kind, angle, offset: 0 })
  }

  const half = cut?.kind === 'vertical' ? Math.floor(halfOf(extent, cut.angle) * 20) / 20 : 0
  return (
    <>
      <Choice label="Coupe" value={cut?.kind ?? 'none'} onChange={choose} options={[{ value: 'none', name: 'Aucune' }, { value: 'vertical', name: 'Verticale' }, { value: 'horizontal', name: 'Horizontale' }]} />
      {cut?.kind === 'horizontal' && (
        <Slider label="Hauteur" value={cut.height} min={Math.ceil(extent.min[2] * 20) / 20} max={Math.floor(extent.max[2] * 20) / 20} step={0.05} text={levelText(cut.height)} onChange={(height) => show({ kind: 'horizontal', height })} />
      )}
      {cut?.kind === 'vertical' && (
        <>
          <Slider label="Position depuis le centre" value={cut.offset} min={-half} max={half} step={0.05} text={typeset(metres(cut.offset))} onChange={(offset) => show({ ...cut, offset })} />
          <Slider label="Direction" value={cut.angle} min={0} max={355} step={5} text={`${cut.angle}°`} onChange={(angle) => show({ ...cut, angle })} />
          <button type="button" className="link" onClick={() => show({ ...cut, angle: whole(cut.angle + 180), offset: -cut.offset })}>Garder l'autre côté</button>
        </>
      )}
      <h3>Coupes du projet</h3>
      <ul className="rows">
        {Object.values(sections).map((section) => {
          const plane = alongSection(section, extent)
          const isShown = cut?.kind === 'vertical' && plane.angle === cut.angle && Math.abs(plane.offset - cut.offset) < 0.01
          return (
            <li key={section.id}>
              <button type="button" aria-pressed={isShown} onClick={() => show(plane)}>{section.name}</button>
              <button type="button" className="icon-button" aria-label={`Modifier ${section.name}`} onClick={() => open(sectionPage(section.id))}><Icon name="edit" /></button>
            </li>
          )
        })}
      </ul>
      <AddSection onAdded={(id) => open(sectionPage(id))} />
    </>
  )
}
