import { directionAt, holderOf, pathsOf, placeOn } from './ends'
import type { Axis } from './ends'
import { elementName, of } from './french'
import { moved } from './moved'
import { aside, upwards, wider } from './motions'
import type { Motion } from './motions'
import { pointAt } from './path'
import { pushed, sidesAcross, sidesOf } from './sides'
import type { Bound, Element, Height, Id, Opening, Param, Path, Point, Project, Wall } from './types'
import { clean, find, given, groupBy, heightOf, resolve } from './values'
import { cleaned, dot, minus, plus, times } from './vectors'
import { areParallel, isSpent, keptOpenings, pushedWalls, sidesOfWall, touching } from './walls-aside'
import type { WallSide } from './walls-aside'
import { withElements } from './writes'

/** One end of a length that goes along the direction in which it is measured. */
export interface Shift {
  bound: Bound
  by: number
}

interface Effect {
  /** The project once the ends have gone. */
  project: Project
  motions: Motion[]
}

/** In French. */
export interface Problem {
  problem: string
}

const nothingLeft = (project: Project, element: Element): Problem => ({ problem: `il ne resterait rien ${of(elementName(project, element))}` })

/**
 * What the building becomes when some ends go along a direction. An end takes as little as possible with it: a level, a wall with the ends
 * of the walls that it holds, an opening with its size. When both ends of one thing go, its size changes.
 */
export function effectOf(project: Project, axis: Axis, shifts: readonly Shift[]): Effect | Problem {
  return axis === 'up' ? upright(project, shifts) : inPlan(project, axis, shifts)
}

// ---------------------------------------------------------------- upright

function upright(start: Project, shifts: readonly Shift[]): Effect | Problem {
  const motions: Motion[] = []
  let project = start
  for (const { bound, by } of shifts) {
    if (bound.kind !== 'level' || by === 0) continue
    const level = project.levels[bound.level]!
    motions.push({ what: level, does: upwards(by) })
    project = { ...project, levels: { ...project.levels, [level.id]: { ...level, elevation: given(clean(placeOn(start, bound, 'up')! + by)) } } }
  }

  // What stands on a level has already gone with it.
  const left = shifts.flatMap(({ bound, by }) => (bound.kind === 'level' ? [] : [{ bound, by: clean(placeOn(start, bound, 'up')! + by - placeOn(project, bound, 'up')!) }]))
  for (const [id, own] of groupBy(left, ({ bound }) => holderOf(bound))) {
    const before = project
    const element = find(before.elements, id)!
    const isLow = ({ bound }: Shift) => bound.kind === 'bottom' || (bound.kind === 'opening' && bound.edge === 'sill')
    const next = raised(before, element, own.find(isLow)?.by, own.find((shift) => !isLow(shift))?.by)
    if (!next) return nothingLeft(start, element)
    project = withElements(before, next)
    const [low, high] = (['bottom', 'top'] as const).map((kind) => {
      const [was, is] = [before, project].map((one) => placeOn(one, { kind, element: id }, 'up'))
      return was === undefined || is === undefined ? undefined : clean(is - was)
    })
    const isWhole = low === undefined || high === undefined || low === high
    if (isWhole && (high ?? low)) motions.push({ what: element, does: upwards((high ?? low)!) })
    if (!isWhole && high) motions.push({ what: element, part: 'le haut', does: upwards(high) })
    if (!isWhole && low) motions.push({ what: element, part: 'le bas', does: upwards(low) })
  }
  return { project, motions }
}

/** An element whose bottom or top goes up, with the others that change for it. Undefined when nothing is left of it. */
function raised(project: Project, element: Element, low: number | undefined, high: number | undefined): Element[] | undefined {
  const up = (height: Height, by: number | undefined): Height => (by ? lifted(project, height, by) : height)
  const more = (param: Param, by: number): Param => (by === 0 ? param : given(clean((resolve(project, param) ?? 0) + by)))
  const isLeft = (size: Param) => (resolve(project, size) ?? 1) > 0
  const isUpright = (from: Height, to: Height) => (heightOf(project, to) ?? Infinity) > (heightOf(project, from) ?? -Infinity)

  switch (element.type) {
    case 'wall': {
      const next = { ...element, base: up(element.base, low), top: up(element.top, high) }
      // Its openings are measured from its base, and stay where they are.
      const openings = !low ? [] : Object.values(project.elements).flatMap((one) =>
        (one.type === 'opening' && one.wall === element.id && !one.sillAt && resolve(project, one.sill) !== undefined ? [{ ...one, sill: more(one.sill, -low) }] : []))
      return isUpright(next.base, next.top) ? [next, ...openings] : undefined
    }
    case 'pillar': case 'lift': {
      const next = { ...element, base: up(element.base, low), top: up(element.top, high) }
      return isUpright(next.base, next.top) ? [next] : undefined
    }
    case 'stair': {
      const next = { ...element, from: up(element.from, low), to: up(element.to, high) }
      return isUpright(next.from, next.to) ? [next] : undefined
    }
    case 'railing': {
      const height = more(element.height, high === undefined ? 0 : high - (low ?? 0))
      return isLeft(height) ? [{ ...element, base: up(element.base, low), height }] : undefined
    }
    case 'footing': {
      const depth = more(element.depth, low === undefined ? 0 : (high ?? 0) - low)
      return isLeft(depth) ? [{ ...element, top: up(element.top, high), depth }] : undefined
    }
    case 'slab': case 'roof': return [{ ...element, top: up(element.top, high ?? low) }]
    case 'opening': {
      const next = resized(project, element, low, high)
      return isLeft(next.height) || next.headAt ? [next] : undefined
    }
    default: return undefined
  }
}

/** Its sill takes its top along, and its top goes alone. */
function resized(project: Project, opening: Opening, sill: number | undefined, head: number | undefined): Opening {
  const { sillAt, headAt } = opening
  const [low, top] = [sill ?? 0, head ?? sill ?? 0]
  const more = (param: Param, by: number): Param => (by === 0 ? param : given(clean((resolve(project, param) ?? 0) + by)))
  return {
    ...opening,
    ...(sillAt ? { sillAt: lifted(project, sillAt, low) } : { sill: more(opening.sill, low) }),
    ...(headAt ? { headAt: lifted(project, headAt, top) } : { height: more(opening.height, top - low) }),
  }
}

function lifted(project: Project, { level, offset }: Height, by: number): Height {
  const next = clean((offset ? (resolve(project, offset) ?? 0) : 0) + by)
  return next === 0 ? { level } : { level, offset: given(next) }
}

// ---------------------------------------------------------------- in plan

function inPlan(start: Project, axis: Point, shifts: readonly Shift[]): Effect | Problem {
  const holders = groupBy(shifts, ({ bound }) => (bound.kind === 'level' ? '' : holderOf(bound)))
  const of = (...types: Array<Element['type']>) => [...holders].flatMap(([id, own]) => {
    const element = find(start.elements, id)
    return element && types.includes(element.type) ? [{ element, own }] : []
  })
  const walls = wallsAside(start, axis, of('wall').flatMap(({ own }) => own))
  if ('problem' in walls) return walls
  let { project } = walls
  const motions = [...walls.motions]

  for (const { element, own } of of('opening')) {
    const opening = project.elements[element.id] as Opening
    const wall = project.elements[opening.wall] as Wall
    const [position, width] = [resolve(project, opening.position)!, resolve(project, opening.width)]
    // The path of its wall can run against the direction of the figures.
    const way = dot(pointAt(wall.path, position).direction, axis)
    const byOf = (edge: 'start' | 'end') => own.find(({ bound }) => bound.kind === 'opening' && bound.edge === edge)?.by
    const [first, last] = [byOf('start'), byOf('end')]
    const ahead = (first ?? last)! * way
    const grows = first === undefined || last === undefined ? 0 : (last - first) * way
    const size = clean((width ?? 1) + grows)
    if (size <= 0) return nothingLeft(start, element)
    project = withElements(project, [{ ...opening, ...(ahead !== 0 && { position: given(clean(position + ahead)) }), ...(grows !== 0 && { width: given(size) }) }])
    if (grows === 0 && ahead !== 0) motions.push({ what: element, does: aside(times(axis, (first ?? last)!)) })
    if (grows !== 0) {
      if (first !== 0) motions.push({ what: element, does: wider(-first! * way, times(axis, -way)) })
      if (last !== 0) motions.push({ what: element, does: wider(last! * way, times(axis, way)) })
    }
  }

  for (const { element, own } of of('pillar', 'lift', 'stair', 'slab', 'roof', 'footing', 'railing', 'limit')) {
    const isWhole = (element.type === 'pillar' || element.type === 'lift' || element.type === 'stair') && own.every(({ by }) => by === own[0]!.by)
    if (own.every(({ by }) => by === 0)) continue
    if (isWhole) {
      const by = times(axis, own[0]!.by)
      project = withElements(project, [moved(element, by)])
      motions.push({ what: element, does: aside(by) })
      continue
    }
    const shape = reshaped(element, axis, own)
    if (!shape) return nothingLeft(start, element)
    project = withElements(project, [shape.element])
    motions.push(...shape.motions)
  }
  return { project, motions }
}

/** Sides of an outline go aside, parallel to themselves. Where no side lies across the direction, only the corner goes. */
function reshaped(element: Element, axis: Point, shifts: readonly Shift[]): { element: Element; motions: Motion[] } | undefined {
  const isClosed = 'outline' in element
  const motions: Motion[] = []
  let first = 0
  const paths = pathsOf(element).map((path): Path | undefined => {
    const own = shifts.flatMap(({ bound, by }) => {
      const index = bound.kind === 'point' ? bound.point - first : -1
      return path.points[index] && by !== 0 ? [{ index, by }] : []
    })
    first += path.points.length
    if (own.length === 0) return path
    const sides = sidesOf(path, isClosed)
    const middle = times(path.points.reduce(plus), 1 / path.points.length)
    const pushes = new Map<number, Point>()
    const corners = new Map<number, Point>()
    for (const { index, by } of own) {
      const beside = sides.filter((side) => side.index === index || (side.index + 1) % path.points.length === index)
      const [side] = sidesAcross(beside, axis)
      if (side) pushes.set(side.index, times(axis, by))
      else corners.set(index, times(axis, by))
      const out = Math.sign(dot(minus(path.points[index]!, middle), axis)) || 1
      motions.push({ what: element, does: wider(by * out, times(axis, out)) })
    }
    const aside = pushed(path, isClosed, pushes)
    const next = { ...aside, points: aside.points.map((at, i) => (corners.has(i) ? cleaned(plus(at, corners.get(i)!)) : at)) }
    return isSpent(path, next, isClosed) ? undefined : next
  })
  if (paths.includes(undefined)) return undefined
  const [path, ...holes] = paths as Path[]
  return { element: { ...element, ...(isClosed ? { outline: path, ...('holes' in element && element.holes && { holes }) } : { path }) } as Element, motions }
}

/** Walls go aside with the ends of those that they hold. At the end of a wall, what holds it goes, or else this end alone. */
function wallsAside(project: Project, axis: Point, shifts: readonly Shift[]): Effect | Problem {
  if (shifts.length === 0) return { project, motions: [] }
  const motions = new Map<Id, Motion>()
  const pushes = new Map<string, Point>()
  const free = new Map<string, { wall: Wall; end: 'start' | 'end'; by: Point }>()
  const keyOf = (side: WallSide) => `${side.wall.id}/${side.index}`
  const storeys = new Set(shifts.map(({ bound }) => project.elements[bound.kind === 'wall' ? bound.wall : '']?.storey))
  const walls = Object.values(project.elements).filter((element): element is Wall => element.type === 'wall' && storeys.has(element.storey))

  for (const { bound, by } of shifts) {
    if (bound.kind !== 'wall') continue
    const wall = project.elements[bound.wall] as Wall
    const sides = sidesOfWall(wall)
    const push = times(axis, by)
    const last = bound.end === 'start' ? sides[0]! : sides.at(-1)!
    let going: WallSide[] = bound.end ? [last] : (sidesAcross(sides, axis).slice(0, 1) as WallSide[])
    if (bound.end && Math.abs(dot(directionAt(wall, bound.end), axis)) > Math.SQRT1_2) {
      const at = bound.end === 'start' ? last.from : last.to
      const near = walls.filter(({ storey }) => storey === wall.storey).flatMap(sidesOfWall)
      going = touching(near, at, wall.id).filter((side) => !areParallel(side.direction, last.direction))
      if (going.length === 0) {
        free.set(`${wall.id}/${bound.end}`, { wall, end: bound.end, by: push })
        const out = bound.end === 'end' ? last.direction : times(last.direction, -1)
        if (by !== 0) motions.set(wall.id, { what: wall, does: wider(dot(push, out), out) })
      }
    }
    for (const side of going) {
      const before = pushes.get(keyOf(side))
      if (before && Math.hypot(...minus(before, push)) > 1e-6) return { problem: `${elementName(project, side.wall)} devrait aller à deux endroits à la fois` }
      pushes.set(keyOf(side), push)
      if (by !== 0) motions.set(side.wall.id, { what: side.wall, does: aside(push) })
    }
  }

  const changed = new Map(pushedWalls(walls, (side) => pushes.get(keyOf(side))).map((wall) => [wall.id, wall]))
  for (const { wall, end, by } of free.values()) {
    const now = changed.get(wall.id) ?? wall
    const last = end === 'start' ? 0 : now.path.points.length - 1
    changed.set(wall.id, { ...now, path: { ...now.path, points: now.path.points.map((at, i) => (i === last ? cleaned(plus(at, by)) : at)) } })
  }
  const spent = [...changed.values()].find(({ id, path }) => isSpent((project.elements[id] as Wall).path, path, false))
  if (spent) return nothingLeft(project, spent)
  const openings = groupBy(Object.values(project.elements).filter((element) => element.type === 'opening'), ({ wall }) => wall)
  const kept = [...changed.values()].flatMap((wall) => keptOpenings(project, project.elements[wall.id] as Wall, wall, openings.get(wall.id) ?? []))
  return { project: withElements(project, [...changed.values(), ...kept]), motions: [...motions.values()] }
}
