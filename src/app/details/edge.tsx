import type { Project, Roof, Slab } from '../../core/types'
import { find } from '../../core/values'
import { common, setAll } from '../panels/common'
import { Fold } from '../parts/fold'
import { useRefusal } from '../parts/refusal'
import type { Detail } from './detail'
import { FinishSelect } from './finish-select'
import { Material } from './marks'
import { SKETCH } from './sketch'
import { bandsOf, thicknessOf } from './wall-section'
import './details.css'

const NONE = 'Celle des couches'
/** The picture, and how high a floor is in it: its layers keep their proportions. */
const [HEIGHT, PLATE, EDGE] = [92, 64, 116]

/** The finish around the edge of a floor or of a roof: the façade hides its layers there, or they are seen. */
export function EdgeDetails(detail: Detail<Slab | Roof>) {
  const { project, elements, run } = detail
  const { tell, refusal } = useRefusal()
  const [first] = elements
  const edge = common(elements, (element) => element.edge ?? null)
  const others = Object.values(project.elements).filter((one): one is Slab => one.type === 'slab' && (one.edge ?? null) !== (edge?.value ?? null))
  const finish = edge?.value ? find(project.finishes, edge.value) : undefined
  const hasOwnKind = elements.every(({ type }) => type === 'slab')
  return (
    <Fold label="Rive" summary={edge ? finish?.name ?? NONE : 'Diverses'}>
      <EdgePicture project={project} plate={first} colour={finish?.colour} />
      <FinishSelect detail={detail} field={['edge']} label="Finition" purpose="facade" none={NONE} />
      {hasOwnKind && edge?.value && others.length > 0 && (
        <button type="button" className="link" onClick={() => tell(run('Rives des dalles', setAll('elements', others, ['edge'], edge.value)))}>Donner la même à toutes les dalles ({others.length + elements.length})</button>
      )}
      {refusal}
    </Fold>
  )
}

/** The edge of a floor in section, seen from the side: its layers, and what hides them. */
function EdgePicture({ project, plate, colour }: { project: Project; plate: Slab | Roof; colour: string | undefined }) {
  // Layers of floors go from the top to the bottom, as those of a wall go from left to right.
  const bands = bandsOf(project, plate.assembly, 'left')
  const scale = PLATE / thicknessOf(bands)
  const top = (HEIGHT - PLATE) / 2
  return (
    <svg className="sketch" viewBox={`0 0 ${SKETCH.width} ${HEIGHT}`} role="img" aria-label="La rive en coupe">
      {bands.map(({ role, from, to, isOpen }, i) => (
        <Material key={i} role={role} isOpen={isOpen} along="across" x={EDGE} y={top + from * scale} width={SKETCH.width - EDGE} height={(to - from) * scale} />
      ))}
      {colour && <rect className="sketch-edge" x={EDGE - 12} y={top} width={12} height={PLATE} style={{ fill: colour }} />}
      <path className="sketch-arrow" d={`M${EDGE - 78} ${HEIGHT / 2}h54m-8-5 8 5-8 5`} />
      <text className="sketch-side" x={EDGE - 51} y={HEIGHT / 2 - 10}>Dehors</text>
    </svg>
  )
}
