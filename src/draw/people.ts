import { memo } from '../core/memo'
import type { ElevationView, Id, Item, Point, Project, SectionLine } from '../core/types'
import { isPerson, silhouetteOf } from '../library'
import type { Polygon } from '../plan'
import { boxOf } from '../plan/polygon'
import type { Shape } from '../shapes/types'
import { across, type Body, type View } from './faces'
import { ringsByLook } from './outline'
import { ringsOf } from './region'
import { bodiesOf, screenOf, sightOf } from './sight'
import type { Mark } from './types'

/** All of them are filled as one: they only give the scale. */
const SOMEONE: Body = { look: { key: 'person', role: 'furniture', type: 'item', finish: null }, shape: '', points: new Float64Array(), indices: [], isClear: false }

interface Seen {
  view: View
  /** What stands in the plane of the picture and hides who is behind it: what a section cuts, or the ground before a façade. */
  screens: readonly Polygon[]
  /** The depth of that plane. Nobody is seen in front of it. */
  from: number
}

const kept = memo<SectionLine | ElevationView, Mark[]>()

/** The people of a section or a façade, in one light tone that comes behind the lines. The building hides them, and furniture does not. */
export function peopleMarks(project: Project, shapes: ReadonlyMap<Id, Shape>, of: SectionLine | ElevationView, { view, screens, from }: Seen, mm: number): Mark[] {
  return kept(of, [project.elements, mm, ...shapes.values()], () => {
    const people = peopleIn(project, shapes, view).filter(({ depth }) => depth > from)
    if (people.length === 0) return []
    const fronts = people.flatMap(({ silhouette, depth }) => silhouette.flatMap((polygon) => screenOf(polygon, depth)).map((front) => ({ ...front, body: SOMEONE })))
    const edges = people.flatMap(({ silhouette, depth }) => silhouette.flatMap(ringsOf).flatMap((ring) => ring.map(([u, v], i) => {
      const [nextU, nextV] = ring[(i + 1) % ring.length]!
      return { body: SOMEONE, a: [u, v, depth] as const, b: [nextU, nextV, depth] as const }
    })))
    const building = bodiesOf([...shapes.values()].filter(({ type }) => type !== 'item'), view).filter((body) => mayHide(body, people))
    const { strokes } = sightOf(building, { fronts: [...screens.flatMap((polygon) => screenOf(polygon, from)), ...fronts], edges }, from)
    const rings = ringsByLook(strokes).get(SOMEONE.look) ?? []
    return [{ kind: 'area', ink: 'person', rings: rings.map((ring) => ring.map(([u, v]) => [u * mm, v * mm] as const)) }]
  })
}

interface Standing {
  /** In metres, where the person is seen in the picture. */
  silhouette: Polygon[]
  depth: number
}

/** Someone without volume, on a storey without height, is nowhere in the picture yet. */
function peopleIn(project: Project, shapes: ReadonlyMap<Id, Shape>, view: View): Standing[] {
  const items = Object.values(project.elements).filter((element): element is Item => element.type === 'item' && isPerson(element.model))
  return items.flatMap((person) => {
    const floor = lowest(shapes.get(person.id))
    if (floor === null) return []
    const [x, y] = person.at
    const placed = (ring: readonly Point[]) => ring.map(([u, v]): Point => [across(view)(person.at) + u, floor + v])
    return [{
      silhouette: silhouetteOf(person, view.ahead).map(({ outer, holes }) => ({ outer: placed(outer), holes: holes.map(placed) })),
      depth: x * view.ahead[0] + y * view.ahead[1] + view.start,
    }]
  })
}

function lowest(shape: Shape | undefined): number | null {
  let low = Infinity
  for (const { positions } of shape?.pieces ?? []) for (let i = 2; i < positions.length; i += 3) low = Math.min(low, positions[i]!)
  return low === Infinity ? null : low
}

function mayHide({ points }: Body, people: readonly Standing[]): boolean {
  const [low, high] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity]] as [[number, number, number], [number, number]]
  for (let i = 0; i < points.length; i += 3) {
    const [u, v, depth] = [points[i]!, points[i + 1]!, points[i + 2]!]
    low[0] = Math.min(low[0], u)
    low[1] = Math.min(low[1], v)
    low[2] = Math.min(low[2], depth)
    high[0] = Math.max(high[0], u)
    high[1] = Math.max(high[1], v)
  }
  return people.some(({ silhouette, depth }) => low[2] < depth && silhouette.some(({ outer }) => {
    const { minX, minY, maxX, maxY } = boxOf(outer)
    return low[0] < maxX && high[0] > minX && low[1] < maxY && high[1] > minY
  }))
}
