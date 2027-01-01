import type { Height, Id, LayerRole, Opening, Project, Wall } from '../../core/types'
import { clean, find, heightOf, resolve } from '../../core/values'
import { outdoorSides } from '../../shapes/storeys'

/** What stands for the thickness of a layer when none is known, in metres. Only for the shape of a picture. */
const SHOWN = 0.1

/** A layer of a wall that is cut, in metres from its front face towards its back. */
export interface Band {
  role: LayerRole
  from: number
  to: number
  /** Its thickness waits for a figure. */
  isOpen: boolean
}

/** The side of the path that is the front of a wall: outdoors, or its right when both sides are indoors. */
export function frontOf(project: Project, wall: Wall): 'left' | 'right' {
  const sides = wall.external ? outdoorSides(project, wall.storey).get(wall.id) : undefined
  return sides?.left && !sides.right ? 'left' : 'right'
}

/** The layers of a composition from the front of a wall. One that is not known is as thick as the others are on average. */
export function bandsOf(project: Project, assembly: Id, front: 'left' | 'right'): Band[] {
  const layers = find(project.assemblies, assembly)?.layers ?? []
  const known = layers.map(({ thickness }) => resolve(project, thickness))
  const figures = known.filter((one) => one !== undefined)
  const usual = figures.length > 0 ? figures.reduce((sum, one) => sum + one, 0) / figures.length : SHOWN
  let at = 0
  const order = layers.map((_, i) => i)
  return (front === 'left' ? order : order.reverse()).map((i): Band => {
    const from = at
    at = clean(at + (known[i] ?? usual))
    return { role: layers[i]!.role, from, to: at, isOpen: known[i] === undefined }
  })
}

export const thicknessOf = (bands: readonly Band[]): number => bands.at(-1)?.to ?? SHOWN

/** From the front face to the path. */
export const pathDepth = ({ line }: Wall, front: 'left' | 'right', thickness: number): number =>
  (line === 'centre' ? thickness / 2 : line === front ? 0 : thickness)

export function wallOf(project: Project, { wall }: Opening): Wall | undefined {
  const found = find(project.elements, wall)
  return found?.type === 'wall' ? found : undefined
}

/** A height in metres above another one. Undefined while one of them is not known. */
export function above(project: Project, height: Height, from: Height): number | undefined {
  const [high, low] = [heightOf(project, height), heightOf(project, from)]
  return high === undefined || low === undefined ? undefined : clean(high - low)
}
