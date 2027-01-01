import { neighbour } from '../core/storeys'
import type { Id } from '../core/types'
import { heightOf } from '../core/values'
import type { Polygon } from '../plan'
import { contains } from '../plan/polygon'
import { polygonOf } from '../plan/rooms'
import { edgesOutside } from './cut-marks'
import { line } from './paper'
import type { PlanStorey } from './plan-storey'
import { region, ringsOf } from './region'
import type { Mark } from './types'

export interface PlanFloor {
  /** Above level 0,00, when it is known. */
  height: number | undefined
  polygons: Polygon[]
}

/** The floors of a storey, one for each height. */
export function floorsOf({ project, of, above }: PlanStorey): PlanFloor[] {
  const slabs = of('slab').map((slab) => ({ ...slab, key: above(slab.top)?.toFixed(3) }))
  return [...new Map(slabs.map(({ key, top }) => [key, top]))].map(([key, top]) => ({
    height: heightOf(project, top),
    polygons: region(slabs.filter((slab) => slab.key === key).flatMap(({ outline, holes }) => polygonOf(outline, holes) ?? [])),
  }))
}

/** The edges of the floors, of the lower roofs that are seen, and, dashed, of what hangs above. `covers` hides them. */
export function floorMarks(plan: PlanStorey, floors: readonly PlanFloor[], terraces: readonly Polygon[], covers: readonly Polygon[]): Mark[] {
  const { project, storey, cut, of, above, onPaper, shape } = plan
  const under = (id: Id | undefined) => of('roof', id ?? '').flatMap(({ outline, holes, top }) => {
    const [polygon, height] = [polygonOf(outline, holes), above(top)]
    return polygon ? [{ polygon, height }] : []
  })
  const isSeen = ({ height }: { height: number | undefined }) => height !== undefined && height <= cut
  const own = under(storey.id)
  const seen = own.filter(isSeen).map(({ polygon }) => polygon)
  const hanging = own.filter((roof) => !isSeen(roof)).map(({ polygon }) => polygon)
  const lower = under(neighbour(project, storey, -1)?.id).filter(isSeen).map(({ polygon }) => polygon)
  const overhead = region(of('slab', neighbour(project, storey, 1)?.id ?? '').flatMap(({ outline, holes }) => polygonOf(outline, holes) ?? []))
  const floor = region(floors.flatMap(({ polygons }) => polygons))
  return [
    ...region(terraces, covers).map((polygon): Mark => ({ kind: 'area', ink: 'finish', rings: ringsOf(shape(polygon)) })),
    ...floors.flatMap(({ polygons }) => edgesOutside('edge', polygons, covers, onPaper)),
    ...edgesOutside('edge', seen, covers, onPaper),
    ...edgesOutside('far-edge', lower, [...covers, ...floor], onPaper),
    ...edgesOutside('above', overhead, covers, onPaper),
    ...edgesOutside('above', hanging, covers, onPaper),
    ...voidMarks(plan, floor),
  ]
}

/** A cross in the holes of the floor that are neither for a stair nor for a lift. */
function voidMarks({ elements, onPaper }: PlanStorey, floor: readonly Polygon[]): Mark[] {
  const ways = elements.flatMap((element) =>
    element.type === 'stair' ? element.path.points : element.type === 'lift' ? element.outline.points : [])
  return floor.flatMap(({ holes }) => holes).filter((hole) => !ways.some((at) => contains({ outer: hole, holes: [] }, at))).flatMap((hole) => {
    const half = Math.floor(hole.length / 2)
    return hole.slice(0, half).map((from, i) => line('far-edge', onPaper([from, hole[i + half]!])))
  })
}
