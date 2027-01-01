import { metres } from '../../core/french'
import type { Element, Roof, Slab, Wall } from '../../core/types'
import { find } from '../../core/values'
import { useDesk } from '../context'
import { Icon } from '../parts/icons'
import { useRefusal } from '../parts/refusal'
import { SelectField } from '../parts/select-field'
import { followers } from '../sharing'
import { assemblyPage, endsOf } from './assembly'
import { outerEnd, ownAssembly, totalOf } from './assembly-commands'
import { common, setAll, type Some } from './common'
import { LayersPicture } from './layers-picture'
import { usePanel } from './pages'
import { useRun } from './run'

type Made = Wall | Slab | Roof

/** What walls, floors and roofs are made of: their composition, its layers, and the side that is outdoors. */
export function MadeOf({ elements }: { elements: Some<Made> }) {
  const project = useDesk((state) => state.project)
  const run = useRun()
  const { open } = usePanel()
  const { tell, refusal } = useRefusal()
  const [element] = elements
  const id = common(elements, (one) => one.assembly)?.value
  const assembly = id === undefined ? undefined : find(project.assemblies, id)
  const total = assembly ? totalOf(project, assembly) : null
  const isShared = id !== undefined && elements.length === 1 && followers(project, 'assemblies', id).length > 1
  return (
    <section>
      <SelectField
        label="Composition" value={id ?? null} isMixed={id === undefined} options={Object.values(project.assemblies).map(({ id, name }) => ({ value: id, name }))}
        onChange={(next) => tell(run(`Composition : ${find(project.assemblies, next)!.name}`, setAll('elements', elements, ['assembly'], next)))}
      />
      {assembly && (
        <button type="button" className="layers-open" aria-label={`Couches de ${assembly.name}`} onClick={() => open(assemblyPage(assembly.id))}>
          <LayersPicture layers={assembly.layers} ends={endsFor(project, element, elements.length, assembly.id)} isPlate={element.type !== 'wall'} />
          <span>{assembly.layers.length > 1 ? `${assembly.layers.length} couches` : '1 couche'}<span className="figure">{total === null ? '?' : metres(total)}<Icon name="next" /></span></span>
        </button>
      )}
      {isShared && <button type="button" className="link" onClick={() => tell(run('Composition propre', ownAssembly(assembly!, element, nameOf(element))))}>Donner sa propre composition</button>}
      {refusal}
    </section>
  )
}

/** One wall knows which of its sides is outdoors. */
function endsFor(project: Parameters<typeof endsOf>[0], element: Element, count: number, id: string): readonly [string, string] {
  const end = count === 1 && element.type === 'wall' ? outerEnd(project, element) : null
  return end === null ? endsOf(project, id) : end === 'first' ? ['Extérieur', 'Intérieur'] : ['Intérieur', 'Extérieur']
}

const nameOf = ({ name, type }: Made) => name || { wall: 'mur', slab: 'dalle', roof: 'toit' }[type]
