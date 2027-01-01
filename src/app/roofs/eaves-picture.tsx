import type { Point, Project, Roof } from '../../core/types'
import { find, layersOf, resolve } from '../../core/values'
import { EAVES, eavesOf } from './eaves'

const FILL = { structure: '#5a5a5a', insulation: '#fffefb', cavity: '#fffefb', finish: '#dcd9d3', unknown: '#fbe6d8' } as const
const path = (points: readonly Point[]) => points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')

/** The low edge of the roof cut through, with its layers and the finish of its edge. */
export function EavesPicture({ project, roof, cut }: { project: Project; roof: Roof; cut: 'plumb' | 'square' }) {
  const [slope] = Object.values(roof.slopes).flatMap((param) => resolve(project, param) ?? [])
  const layers = layersOf(project, find(project.assemblies, roof.assembly))
  const { bands, edge } = eavesOf(layers, slope ?? 0, cut)
  const finish = roof.edge === undefined ? undefined : find(project.finishes, roof.edge)
  const colourOf = (i: number) => {
    const { role, material } = layers[i]!
    return (role === 'structure' || role === 'cavity' || material === undefined ? undefined : find(project.finishes, material)?.colour) ?? FILL[role]
  }
  return (
    <svg className="roof-eaves" viewBox={`0 0 ${EAVES.width} ${EAVES.height}`} aria-hidden="true">
      {bands.map(({ corners, isWaiting }, i) => <path key={i} className={isWaiting ? 'is-waiting' : undefined} d={`M${path(corners)}Z`} fill={isWaiting ? 'none' : colourOf(i)} />)}
      {finish && <path className="roof-eaves-edge" d={`M${path(edge)}`} style={{ stroke: finish.colour }} />}
    </svg>
  )
}
