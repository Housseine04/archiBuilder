import type { Point } from '../core/types'
import { belowIn, joinedOf, makeDormer, type Carried } from './dormers'
import { holder, overlap } from './place'
import type { Slope } from './slopes'
import type { Rims } from './solid'
import type { Answer, RoofForm, Surface } from './types'
import { placeWindow, type Placed } from './windows'

/** A hole through the layers, for a roof window or under a dormer. */
export interface Opening {
  name: string
  /** In plan, where it is the widest. */
  outline: readonly Point[][]
  /** For each surface, the plane in which it is and what is open there. */
  planes: readonly number[]
  loops: readonly Point[][][]
  /** For each layer, its leaning sides, or what closes its bottom where its top is not open. */
  rims: readonly Rims[]
  closed: readonly Surface[]
  window?: Placed
  dormer?: Carried
}

type Hole = Omit<Opening, 'planes'> & { slopes: readonly Slope[] }

/** The openings that have their place in the roof, and why the others have none. */
export function openingsOf(form: RoofForm, depths: readonly number[], surfaces: readonly Surface[]): { placed: Opening[]; left: string[] } {
  const placed: Opening[] = []
  const left: string[] = []
  const all = [
    ...form.windows.map((own) => windowHole(own.name, placeWindow(form, own, depths))),
    ...form.dormers.map((own) => dormerHole(own.name, makeDormer(form, own))),
  ]
  for (const hole of all) {
    if (!hole.ok) {
      left.push(hole.reason)
      continue
    }
    const { slopes, ...own } = hole.made
    // The front of a dormer may be in line with the edge of the roof: what is open starts behind its walls.
    const [strict, touching] = own.dormer ? [[], own.outline] : [own.outline, []]
    const planes = surfaces.map((surface, i) => holder(surface, slopes[i]!, [...(i === 0 ? strict : []), ...own.loops[i]!], i === 0 ? touching : []))
    const other = placed.find(({ outline }) => outline.some((a) => own.outline.some((b) => overlap(a, b))))
    if (planes.includes(-1)) left.push(`${own.name} dépasse de son versant`)
    else if (other) left.push(`${own.name} chevauche ${other.name}`)
    else placed.push({ ...own, planes })
  }
  return { placed, left }
}

const windowHole = (name: string, answer: Answer<Placed>): Answer<Hole> => {
  if (!answer.ok) return answer
  const { made: window } = answer
  return {
    ok: true, made: {
      name, window, slopes: window.slopes, outline: [window.outline], loops: window.shapes.map((shape) => [shape]), closed: [],
      rims: window.shapes.slice(1).map((shape, i) => ({ top: window.shapes[i]!.toReversed(), bottom: shape.toReversed() })),
    },
  }
}

function dormerHole(name: string, answer: Answer<Carried>): Answer<Hole> {
  if (!answer.ok) return answer
  const { made: dormer } = answer
  const ceilings = dormer.slopes.map(({ plane }) => dormer.ceilingOver(plane))
  return {
    ok: true, made: {
      name, dormer, slopes: dormer.slopes, outline: dormer.outline, loops: ceilings.map(joinedOf), rims: [],
      closed: ceilings.slice(1).map((ceiling, i) => belowIn(ceiling, dormer.slopes[i]!.plane)),
    },
  }
}
