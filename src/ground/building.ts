import { flightsOf, goingOf } from '../core/stairs'
import type { Element, Id, Point, Project, Roof, Slab, Stair } from '../core/types'
import { find, heightOf, resolve } from '../core/values'
import { region, ringsOf } from '../draw/region'
import { assemblyThickness } from '../plan'
import { area, boxesMeet, boxOf, contains, isInBox, type Polygon } from '../plan/polygon'
import { polygonOf, survey } from '../plan/rooms'
import { acrossFlight, landingOf } from '../shapes/across'
import { platesOf, standingWalls, type Plate, type Standing } from '../shapes/storeys'
import { NARROW } from './constants'
import { flatAt, heightOn, planeOf } from './plane'
import type { Cut, Plane } from './types'

const block = (polygon: Polygon, low: number, high: number, by: Cut['by']): Cut => ({ polygon, bottom: flatAt(low), high, by })

/** Something that one walks on, with air above it: a floor, or a part of a stair. Its underside lies between `low` and `top`. */
interface Walked {
  places: Polygon[]
  bottom: Plane
  low: number
  top: number
}

/**
 * The places where a building leaves no ground: its parts, and the air above its floors up to what covers them, or up to the sky.
 * A roof has no such air, so a cellar that goes on under the garden carries its earth. A room without a floor of its own has its air
 * from the level of its storey. Only what begins below `highest` counts.
 */
export function buildingCuts(project: Project, highest: number): { cuts: Cut[]; incomplete: Id[] } {
  const plates = platesOf(project)
  const walls = Object.keys(project.storeys).flatMap((storey) => standingWalls(project, storey))
  const blocks = Object.values(project.elements).flatMap((element): Cut[] => {
    if (element.type !== 'pillar' && element.type !== 'lift' && element.type !== 'footing') return []
    const [polygon, high] = [polygonOf(element.outline, element.type === 'footing' ? element.holes : []), heightOf(project, element.top)]
    const depth = element.type === 'footing' ? resolve(project, element.depth) : undefined
    const low = element.type === 'footing' ? (high === undefined || depth === undefined ? undefined : high - depth) : heightOf(project, element.base)
    return polygon && low !== undefined && high !== undefined ? [block(polygon, low, high, 'building')] : []
  })
  const solid = [
    ...walls.map(({ polygon, low, high }) => block(polygon, low, high, 'building')),
    ...plates.map(({ polygon, low, high }) => block(polygon, low, high, 'building')),
    ...blocks,
  ]
  const floors = [...plates.filter(({ isRoof }) => !isRoof), ...bareRooms(project, plates)].map((plate): Walked => {
    const gaps = gapsAround(plate, walls)
    return { places: gaps.length > 0 ? region([plate.polygon, ...gaps]) : [plate.polygon], bottom: flatAt(plate.high), low: plate.high, top: plate.high }
  })
  const stairs = Object.values(project.elements).flatMap((element) => (element.type === 'stair' ? stepsOf(project, element) : []))
  const air = [...floors, ...stairs].filter(({ low }) => low < highest).flatMap(({ places, bottom, low, top }): Cut[] => {
    const covers = plates.filter((plate) => plate.low >= top - 1e-6).sort((a, b) => a.low - b.low)
    const found: Cut[] = []
    let open = places
    for (const cover of covers) {
      const rest = region(open, [cover.polygon])
      if (cover.low > low) found.push(...region(open, rest).map((polygon): Cut => ({ polygon, bottom, high: cover.low, by: 'air' })))
      open = rest
      if (open.length === 0) break
    }
    return [...found, ...open.map((polygon): Cut => ({ polygon, bottom, high: Infinity, by: 'air' }))]
  })
  return { cuts: [...solid.filter(({ bottom: [, , low], high }) => low < highest && high > low), ...air], incomplete: incompleteIn(project, highest) }
}

/** Two places of a stair closer than this are one, in metres. */
const SAME = 1e-6

/**
 * The parts of a stair, with the air over them: the ground is taken away above the line of the inside corners of its steps, and above its
 * landings. So the steps that go down from the land to a yard or to a door of the cellar are not buried. None while its steps are unknown.
 */
function stepsOf(project: Project, stair: Stair): Walked[] {
  const [from, to, width, shared] = [heightOf(project, stair.from), heightOf(project, stair.to), resolve(project, stair.width), flightsOf(project, stair)]
  if (from === undefined || to === undefined || to <= from || width === undefined || !shared || 'reason' in shared) return []
  const { flights } = shared
  const riser = (to - from) / flights.reduce((sum, { risers }) => sum + risers, 0)
  const parts: Walked[] = []
  let low = from
  flights.forEach((flight, i) => {
    const [across, going, length, foot] = [flight.risers > 1 ? acrossFlight(stair.path, width / 2, flights, i) : null, goingOf(flight), flight.to - flight.from, low]
    const stops = across ? [0, ...across.corners.filter((at) => at > SAME && at < length - SAME), length] : []
    stops.slice(1).forEach((end, k) => {
      const [start, height] = [stops[k]!, (at: number) => foot + (at / going) * riser]
      const [[a, b], [c, d]] = [across!.at(start), across!.at(end)]
      const bottom = planeOf([...a, height(start)], [...b, height(start)], [...c, height(end)]) ?? planeOf([...a, height(start)], [...b, height(start)], [...d, height(end)])
      // Around an inside corner, the two lines across the stair start at one place.
      const outer = [b, d, c, a].filter((at, n, all) => Math.hypot(at[0] - all.at(n - 1)![0], at[1] - all.at(n - 1)![1]) > SAME)
      if (bottom && outer.length > 2) parts.push({ places: [{ outer, holes: [] }], bottom, low: height(start), top: Math.max(...outer.map((at) => heightOn(bottom, at))) })
    })
    low += flight.risers * riser
    const next = flights[i + 1]
    if (next) parts.push(...landingOf(stair.path, width / 2, flight, next).polygons.map((polygon): Walked => ({ places: [polygon], bottom: flatAt(low), low, top: low })))
  })
  return parts
}

/** The rooms indoors whose floor is not drawn, as far as their walls close them: one stands in them on the earth, at the level of their storey. */
function bareRooms(project: Project, plates: readonly Plate[]): Standing[] {
  return survey(project).flatMap(({ rooms }) => rooms).flatMap(({ id, boundary }): Standing[] => {
    const room = find(project.elements, id)
    if (room?.type !== 'room' || room.use !== 'interior' || !boundary) return []
    if (plates.some(({ storey, isRoof, polygon }) => storey === room.storey && !isRoof && contains(polygon, room.at))) return []
    const high = heightOf(project, { level: find(project.storeys, room.storey)?.level ?? '' })
    return high === undefined ? [] : [{ polygon: boundary, box: boxOf(boundary.outer), low: high, high }]
  })
}

/** What is missing between a floor and the walls that close around it: no earth stands there, up the face of the wall. */
function gapsAround({ polygon, box, high }: Standing, walls: readonly Standing[]): Polygon[] {
  const around = walls.filter((wall) => wall.low <= high && wall.high > high && boxesMeet(box, wall.box, NARROW)).map((wall) => wall.polygon)
  const closed = region(around).flatMap(({ holes }) => holes.map((hole) => ({ outer: hole.toReversed(), holes: [] })))
  return region(closed, [polygon, ...around]).filter((gap) => 2 * area(gap) < NARROW * ringsOf(gap).reduce((sum, ring) => sum + lengthOf(ring), 0))
}

const lengthOf = (ring: readonly Point[]) => ring.reduce((sum, [x, y], i) => sum + Math.hypot(x - ring.at(i - 1)![0], y - ring.at(i - 1)![1]), 0)

/** The parts of a building that may stand in the ground and miss a value that says how much of it they take. */
function incompleteIn(project: Project, highest: number): Id[] {
  const elements = Object.values(project.elements)
  const floors = elements.filter((element): element is Slab | Roof => element.type === 'slab' || (element.type === 'roof' && Object.keys(element.slopes).length === 0))
    .map((element) => ({ id: element.id, top: heightOf(project, element.top), box: boxOf(element.outline.points) }))
  const isMissing = (element: Element): boolean => {
    switch (element.type) {
      case 'wall': case 'pillar': case 'lift': {
        const low = heightOf(project, element.base)
        if (low !== undefined && low >= highest) return false
        return low === undefined || heightOf(project, element.top) === undefined || (element.type === 'wall' && assemblyThickness(project, element.assembly) === undefined)
      }
      case 'footing': return heightOf(project, element.top) === undefined || resolve(project, element.depth) === undefined || element.extent === 'unknown'
      case 'stair': {
        const low = heightOf(project, element.from)
        if ((low !== undefined && low >= highest) || stepsOf(project, element).length > 0) return false
        // Indoors, a stair starts or ends on a floor, and the air of the room is already there.
        const { points } = element.path
        return ![points[0]!, points.at(-1)!].some((at) => floors.some(({ box }) => isInBox(box, at)))
      }
      case 'slab': case 'roof': {
        const own = floors.find(({ id }) => id === element.id)
        if (!own || (own.top !== undefined && assemblyThickness(project, element.assembly) !== undefined)) return false
        // However thick it is, a floor above the land does not go through the one below it.
        return own.top === undefined || own.top < highest || !floors.some(({ top, box }) => top !== undefined && top < own.top! && boxesMeet(box, own.box))
      }
      default: return false
    }
  }
  return elements.filter(isMissing).map(({ id }) => id)
}
