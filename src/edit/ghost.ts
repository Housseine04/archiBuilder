import type { Element, Id, Opening, Point, SectionLine, Wall } from '../core/types'
import { find, resolve } from '../core/values'
import { symbolOf } from '../draw/furniture'
import { stepsOf } from '../draw/plan-stairs'
import { shapesOf } from '../plan/joints'
import { outlineOf } from '../plan/body'
import { flatten, type Polygon } from '../plan'
import { storeyWalls } from '../plan/walls'
import { DOOR, RAILING } from '../shapes/display'
import { ribbon } from '../shapes/ribbon'
import { MARK, MOST_JOINED } from './limits'
import { from as going, gap, leftOf, middleOf, minus, nearestOn, plus, times, towards } from './plane'
import { acrossOf, bandOf, isNear, placeOf, pointOn, type Scene, type WallPlace } from './scene'
import type { Overlay } from './types'

/** Walls this close to the ends of a wall can change the way it is cut. */
const AROUND = 1
/** Straight parts of the quarter turn of a door. */
const TURN = 8

export const ghost = (rings: Point[][], isRefused = false): Overlay => ({ kind: 'ghost', rings, isRefused })
export const axis = (...points: Point[]): Overlay => ({ kind: 'line', points, closed: false, look: 'axis' })
export const measure = (from: Point, to: Point, field: string | null = null, value = gap(from, to)): Overlay => ({ kind: 'measure', from, to, value, field })

/** A line that the ghost follows there and back. */
const open = (points: readonly Point[]): Point[] => [...points, ...points.slice(1, -1).reverse()]

/** Elements as they will be, drawn like the plan. Their walls are joined to those that stay. */
export function ghostsOf(scene: Scene, elements: readonly Element[], isRefused = false): Overlay[] {
  const walls = elements.filter((element) => element.type === 'wall')
  const places = new Map(walls.map((wall) => [wall.id, placeOf(scene.project, wall)]))
  const moved = new Set(elements.map(({ id }) => id))
  const openings = [
    ...elements.filter((element) => element.type === 'opening'),
    ...walls.flatMap(({ id }) => scene.openings.get(id) ?? []).filter(({ id }) => !moved.has(id)),
  ]
  const rings = [
    ...wallRings(scene, walls),
    ...openings.flatMap((opening) => {
      const place = places.get(opening.wall) ?? scene.walls.get(opening.wall)
      return place ? openingRings(scene, opening, place) : []
    }),
    ...elements.flatMap((element) => (element.type === 'wall' || element.type === 'opening' ? [] : ringsOf(scene, element))),
  ]
  const thin = [...places.values()].filter(({ isThick }) => !isThick).map(({ points }) => axis(...points))
  return [...(rings.length > 0 ? [ghost(rings, isRefused)] : []), ...thin]
}

function wallRings(scene: Scene, walls: readonly Wall[]): Point[][] {
  if (walls.length === 0) return []
  if (walls.length > MOST_JOINED) return walls.flatMap((wall) => ringsAlone(scene, wall))
  const own = new Set(walls.map(({ id }) => id))
  const ends = walls.flatMap(({ path: { points } }) => [points[0]!, points.at(-1)!])
  const around = [...scene.walls.values()].filter(({ wall, edges }) => !own.has(wall.id) && edges.some((edge) =>
    ends.some((end) => isNear(edge.box, end, AROUND) && nearestOn(end, edge.from, edge.to).gap <= AROUND)))
  const joined = [...(walls.length + around.length > MOST_JOINED ? [] : around.map(({ wall }) => wall)), ...walls]
  const { walls: shaped, bodies, joints } = storeyWalls({ ...scene.project, elements: Object.fromEntries(joined.map((wall) => [wall.id, wall])) }, scene.storey)
  return shapesOf(bodies, joints).flatMap((pieces, i) => (own.has(shaped[i]!.id) ? allRings(outlineOf(pieces)) : []))
}

const allRings = ({ outer, holes }: Polygon): Point[][] => [outer, ...holes]

/** One of many walls: as it is now when it only goes aside, or else not cut at its ends. */
function ringsAlone(scene: Scene, wall: Wall): Point[][] {
  const [before, outline] = [scene.walls.get(wall.id)?.wall.path.points, scene.outlines().get(wall.id)]
  const { points } = wall.path
  if (before && outline && before.length === points.length) {
    const by = minus(points[0]!, before[0]!)
    if (points.every((at, i) => gap(at, plus(before[i]!, by)) < 1e-6)) return allRings(outline).map((ring) => ring.map((at) => plus(at, by)))
  }
  const place = placeOf(scene.project, wall)
  const band = bandOf(place, 0, place.length)
  return band ? allRings(band) : []
}

/** An opening in its wall. A line across the wall while its width is unknown. */
function openingRings({ project }: Scene, opening: Opening, place: WallPlace): Point[][] {
  const [from, width] = [resolve(project, opening.position), resolve(project, opening.width)]
  if (from === undefined) return []
  const band = width === undefined ? null : bandOf(place, from, from + width)
  if (!band || width === undefined) return [acrossOf(place, from)]
  return [band.outer, ...(opening.leaf ? leafRings(place, from, width, opening.leaf) : [])]
}

/** The leaves at a right angle, with their quarter turn. */
function leafRings(place: WallPlace, from: number, width: number, { hinge, side, double }: NonNullable<Opening['leaf']>): Point[][] {
  const long = double ? width / 2 : width
  return (double ? (['start', 'end'] as const) : [hinge]).map((at) => {
    const { at: jamb, direction } = pointOn(place, at === 'start' ? from : from + width)
    const along = at === 'start' ? direction : times(direction, -1)
    const [left, isLeft] = [leftOf(direction), side === 'left']
    const pivot = going(jamb, left, isLeft ? place.left : place.right)
    const out = times(left, isLeft ? 1 : -1)
    const turn = Array.from({ length: TURN + 1 }, (_, i): Point => {
      const angle = (i / TURN) * (Math.PI / 2)
      return plus(pivot, plus(times(along, long * Math.cos(angle)), times(out, long * Math.sin(angle))))
    })
    return [pivot, ...turn, going(going(pivot, out, long), along, DOOR.leaf), going(pivot, along, DOOR.leaf)]
  })
}

function ringsOf({ project }: Scene, element: Exclude<Element, Wall | Opening>): Point[][] {
  switch (element.type) {
    case 'slab': case 'roof': case 'footing': return [element.outline, ...element.holes ?? []].map((path) => flatten(path, true))
    case 'pillar': case 'lift': return [flatten(element.outline, true)]
    case 'railing': {
      const band = ribbon(element.path, 0, Infinity, RAILING.rail.width / 2, -RAILING.rail.width / 2)
      return band ? [band.outer] : []
    }
    case 'stair': {
      const steps = stepsOf(project, element)
      if (steps) return [...steps.risers.slice(1).map((at, i) => steps.part(steps.risers[i]!, at).outer), open(flatten(element.path, false))]
      const width = resolve(project, element.width)
      const band = width === undefined ? null : ribbon(element.path, 0, Infinity, width / 2, -width / 2)
      return [...(band ? [band.outer] : []), open(flatten(element.path, false))]
    }
    case 'limit': return [open(flatten(element.path, false))]
    case 'room': return [nameMark(element.at)]
    case 'item': return symbolOf(element)?.map(({ points, closed }) => (closed ? points : open(points))) ?? [nameMark(element.at)]
  }
}

/** Where the name of a room stands. */
const nameMark = ([x, y]: Point): Point[] => [[x - MARK.name, y], [x, y - MARK.name], [x + MARK.name, y], [x, y + MARK.name]]

/** A section line, with an arrow towards what it shows. */
export function sectionMarks({ from, to }: Pick<SectionLine, 'from' | 'to'>, look: Extract<Overlay, { kind: 'line' }>['look'] = 'axis'): Overlay[] {
  const middle = middleOf(from, to)
  const [along, left] = [towards(from, to), leftOf(towards(from, to))]
  const tip = going(middle, left, 2 * MARK.arrow)
  const barb = (side: number) => going(going(tip, left, -MARK.arrow), along, (side * MARK.arrow) / 2)
  return [[from, to], [middle, tip], [barb(1), tip, barb(-1)]].map((points) => ({ kind: 'line', points: points as Point[], closed: false, look }))
}

/** The outline of something that is there, to show that it is chosen or under the hand. */
export function contourOf(scene: Scene, id: Id, look: 'selected' | 'hovered'): Overlay[] {
  const section = find(scene.project.elements, id) ? undefined : find(scene.project.sections, id)
  if (section) return sectionMarks(section, look)
  const placed = scene.placed.find((one) => one.id === id)
  if (!placed) return []
  const { body, line, type } = placed
  if (type === 'room') return [{ kind: 'line', points: nameMark(line[0]!), closed: true, look }]
  if (!body) return [{ kind: 'line', points: line, closed: false, look }]
  return [body.outer, ...body.holes].map((points) => ({ kind: 'line', points, closed: true, look }))
}
