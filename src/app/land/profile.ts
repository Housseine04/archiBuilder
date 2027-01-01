import { flatten } from '../../core/path'
import type { Dig, Id, Point, Project, SectionLine } from '../../core/types'
import { heightOf } from '../../core/values'
import { crossSection } from '../../draw/cross-section'
import { across, type View } from '../../draw/faces'
import { landInSection, landOf, type LandView } from '../../draw/land'
import { crossed, viewOf } from '../../draw/section-plane'
import { slopedRoofs } from '../../draw/seen-roofs'
import { isClosed, isDig, partOf, pathOf } from '../../edit/land/parts'
import { dot, from as going, leftOf } from '../../edit/plane'
import { sceneOf } from '../../edit/scene'
import type { GroundLine } from '../../ground/types'
import { pathLength } from '../../plan'
import { boxOf, type Polygon } from '../../plan/polygon'
import { platesOf, standingWalls, type Standing } from '../../shapes/storeys'
import { PROFILE } from './constants'

export type Way = 'long' | 'short'

/** The ground against the building, cut upright through the middle of one of them. In metres: across, and above level 0,00. */
export interface Profile {
  way: Way
  /** Where it is cut on the plan. */
  line: readonly [Point, Point]
  from: number
  to: number
  low: number
  high: number
  /** The walls and floors that are cut. */
  building: Array<{ from: number; to: number; low: number; high: number }>
  /** The sloped roofs that are cut. */
  roofs: Polygon[]
  /** Null while nothing says how high the ground is. */
  land: LandView | null
  /** The bottom of what is dug and chosen, where its height is known. */
  dug: Point[][]
  /** The height of the ground at both ends, or null where it is unknown. */
  ends: readonly [number | null, number | null]
}

/**
 * Cuts along the building or square to it. What is dug and chosen is cut through its own middle. Without a `way`, a ramp is cut along its
 * slope, and a yard together with the building where both are in one line. Null while there is nothing to cut.
 */
export function profileOf(project: Project, way: Way | null, chosen: Id | null): Profile | null {
  if (way) return cutAlong(project, way, chosen)
  const [long, short] = [cutAlong(project, 'long', chosen), cutAlong(project, 'short', chosen)]
  if (!long || !short) return null
  const isShort = partOf(project, chosen)?.kind === 'ramp' ? widthOf(short.dug) > widthOf(long.dug) : long.building.length === 0 && short.building.length > 0
  return isShort ? short : long
}

const widthOf = (lines: readonly Point[][]) => {
  const places = lines.flat().map(([u]) => u)
  return Math.max(...places) - Math.min(...places)
}

function cutAlong(project: Project, way: Way, chosen: Id | null): Profile | null {
  const walls = Object.keys(project.storeys).flatMap((storey) => standingWalls(project, storey))
  const solids: Standing[] = [...platesOf(project), ...walls]
  const part = partOf(project, chosen)
  const focus = part && isDig(part) ? flatten(pathOf(part), isClosed(part)) : []
  const around = solids.length > 0 ? solids.flatMap(({ polygon }) => polygon.outer) : project.settings.ground?.outline.points ?? []
  if (around.length === 0) return null

  const [first] = Object.keys(project.storeys)
  const { axes: [main] } = sceneOf(project, first ?? '')
  const size = (direction: Point) => {
    const places = around.map((at) => dot(at, direction))
    return Math.max(...places) - Math.min(...places)
  }
  const isMainLong = size(main) >= size(leftOf(main))
  const right = rightwards(isMainLong === (way === 'long') ? main : leftOf(main))
  const cutAt = (place: Point): SectionLine => ({ id: '', name: '', from: place, to: going(place, right, 1) })
  const middle = clearPlace(focus.length > 0 ? focus : around, leftOf(right), (place) => {
    const section = cutAt(place)
    return walls.every(({ polygon }) => crossed(section, viewOf(section), polygon).every(([from, to]) => to - from < PROFILE.along))
  })
  const section = cutAt(middle)
  const view = viewOf(section)
  const building = solids.flatMap(({ polygon, low, high }) => crossed(section, view, polygon).map(([from, to]) => ({ from, to, low, high })))
  const roofs = roofsIn(project, view)

  const shown = [...building.flatMap(({ from, to }) => [from, to]), ...roofs.flatMap(({ outer }) => outer.map(([u]) => u)), ...focus.map(across(view)), ...(building.length + focus.length === 0 ? around.map(across(view)) : [])]
  const [left, last] = [Math.min(...shown), Math.max(...shown)]
  const aside = Math.max(PROFILE.aside, (last - left) * PROFILE.part)
  const [from, to] = [left - aside, last + aside]
  const { land } = landOf(project)
  const cut = land && deepened(landInSection(land, section, view))
  const dug = part && isDig(part) ? bottomOf(project, part, section, view) : []
  const tops = cut ? cut.top.flatMap((line) => within(line, from, to)) : []
  const heights = [0, ...dug.flat().map(([, height]) => height), ...building.flatMap(({ low, high }) => [low, high]), ...roofs.flatMap(({ outer }) => outer.map(([, height]) => height)), ...tops.map(([, height]) => height), ...(cut?.walls.flatMap(({ outer }) => outer.filter(([u]) => u > from && u < to).map(([, height]) => height)) ?? [])]
  const place = (distance: number): Point => going(middle, right, distance - across(view)(middle))
  return {
    way, line: [place(from), place(to)], from, to, building, roofs, land: cut, dug, low: Math.min(...heights), high: Math.max(...heights),
    ends: [heightAt(tops, from), heightAt(tops, to)],
  }
}

/** What the cut takes of the sloped roofs, layer by layer. */
function roofsIn(project: Project, { right, ahead, start }: View): Polygon[] {
  return slopedRoofs(project).built.flatMap(({ built: { layers, dormers } }) => [...layers, ...dormers.flatMap((dormer) => dormer.layers)]).flatMap(({ positions, indices }) => {
    const points = new Float64Array(positions.length)
    for (let i = 0; i < positions.length; i += 3) {
      const [x, y] = [positions[i]!, positions[i + 1]!]
      points[i] = dot([x, y], right)
      points[i + 1] = positions[i + 2]!
      points[i + 2] = dot([x, y], ahead) + start
    }
    return crossSection({ points, indices })
  })
}

/** The bottom of a yard where it is cut, or the slope of a ramp seen from the side. */
function bottomOf(project: Project, dig: Dig, section: SectionLine, view: View): Point[][] {
  if (dig.kind === 'well') {
    const bottom = heightOf(project, dig.bottom)
    return bottom === undefined ? [] : crossed(section, view, { outer: flatten(dig.outline, true), holes: [] }).map(([from, to]) => [[from, bottom], [to, bottom]])
  }
  const [from, to] = [heightOf(project, dig.from), heightOf(project, dig.to)]
  if (from === undefined || to === undefined) return []
  const points = flatten(dig.path, false)
  const length = pathLength(dig.path)
  return [points.map((at, i): Point => [across(view)(at), from + ((to - from) * pathLength({ points: points.slice(0, i + 1) })) / length])]
}

/** The earth goes on under the picture. */
function deepened(land: LandView): LandView {
  const floor = Math.min(...land.earth.flatMap(({ outer }) => outer.map(([, height]) => height)))
  const down = ([u, height]: Point): Point => [u, height < floor + 1e-6 ? floor - PROFILE.deep : height]
  return { ...land, earth: land.earth.map(({ outer, holes }) => ({ outer: outer.map(down), holes })) }
}

/** Sections are read from the left to the right of the plan, or from its bottom to its top. */
const rightwards = ([x, y]: Point): Point => (x < -1e-9 || (Math.abs(x) <= 1e-9 && y < 0) ? [-x, -y] : [x, y])

/** The middle, or a place beside it where no wall is cut along its length: it would be a black block. */
function clearPlace(points: readonly Point[], aside: Point, isClear: (place: Point) => boolean): Point {
  const { minX, minY, maxX, maxY } = boxOf(points)
  const middle: Point = [(minX + maxX) / 2, (minY + maxY) / 2]
  const places = points.map((at) => dot(at, aside))
  const size = Math.max(...places) - Math.min(...places)
  return PROFILE.beside.map((part) => going(middle, aside, part * size)).find(isClear) ?? middle
}

/** The places of a line between two others, those included. */
function within({ points }: GroundLine, from: number, to: number): Point[] {
  return points.slice(1).flatMap((end, i): Point[] => {
    const start = points[i]!
    if (end[0] <= from || start[0] >= to) return []
    const at = (u: number): Point => [u, start[1] + ((end[1] - start[1]) * (u - start[0])) / (end[0] - start[0])]
    return [start[0] < from ? at(from) : start, end[0] > to ? at(to) : end]
  })
}

const heightAt = (tops: readonly Point[], u: number): number | null => tops.find(([x]) => Math.abs(x - u) < 1e-6)?.[1] ?? null
