import { flatten } from '../../core/path'
import type { Id, Point, Project, SectionLine } from '../../core/types'
import { across } from '../../draw/faces'
import { landInSection, landOf, type LandView } from '../../draw/land'
import { crossed, viewOf } from '../../draw/section-plane'
import { isClosed, partOf, pathOf } from '../../edit/land/parts'
import { dot, from as going, leftOf } from '../../edit/plane'
import { sceneOf } from '../../edit/scene'
import type { GroundLine } from '../../ground/types'
import { boxOf } from '../../plan/polygon'
import { platesOf, standingWalls } from '../../shapes/storeys'
import { PROFILE } from './constants'

export type Way = 'long' | 'short'

/** The ground against the building, cut upright through the middle of one of them. In metres: across, and above level 0,00. */
export interface Profile {
  /** Where it is cut on the plan. */
  line: readonly [Point, Point]
  from: number
  to: number
  low: number
  high: number
  /** The walls and floors that are cut. */
  building: Array<{ from: number; to: number; low: number; high: number }>
  /** Null while nothing says how high the ground is. */
  land: LandView | null
  /** The height of the ground at both ends, or null where it is unknown. */
  ends: readonly [number | null, number | null]
}

/** Cuts along the building or square to it, through the part of the land that is chosen. Null while there is nothing to cut. */
export function profileOf(project: Project, way: Way, chosen: Id | null): Profile | null {
  const solids = [...platesOf(project), ...Object.keys(project.storeys).flatMap((storey) => standingWalls(project, storey))]
  const part = partOf(project, chosen)
  const focus = part && part.kind !== 'plot' ? flatten(pathOf(part), isClosed(part)) : []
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
  const middle = middleOf(focus.length > 0 ? focus : around)
  const section: SectionLine = { id: '', name: '', from: middle, to: going(middle, right, 1) }
  const view = viewOf(section)
  const building = solids.flatMap(({ polygon, low, high }) => crossed(section, view, polygon).map(([from, to]) => ({ from, to, low, high })))

  const shown = [...building.flatMap(({ from, to }) => [from, to]), ...focus.map(across(view)), ...(building.length + focus.length === 0 ? around.map(across(view)) : [])]
  const [left, last] = [Math.min(...shown), Math.max(...shown)]
  const aside = Math.max(PROFILE.aside, (last - left) * PROFILE.part)
  const [from, to] = [left - aside, last + aside]
  const { land } = landOf(project)
  const cut = land && landInSection(land, section, view)
  const tops = cut ? cut.top.flatMap((line) => within(line, from, to)) : []
  const heights = [0, ...building.flatMap(({ low, high }) => [low, high]), ...tops.map(([, height]) => height), ...(cut?.walls.flatMap(({ outer }) => outer.filter(([u]) => u > from && u < to).map(([, height]) => height)) ?? [])]
  const place = (distance: number): Point => going(middle, right, distance - across(view)(middle))
  return {
    line: [place(from), place(to)], from, to, building, land: cut,
    low: Math.min(...heights) - PROFILE.under, high: Math.max(...heights) + PROFILE.over,
    ends: [heightAt(tops, from), heightAt(tops, to)],
  }
}

/** Sections are read from the left to the right of the plan, or from its bottom to its top. */
const rightwards = ([x, y]: Point): Point => (x < -1e-9 || (Math.abs(x) <= 1e-9 && y < 0) ? [-x, -y] : [x, y])

function middleOf(points: readonly Point[]): Point {
  const { minX, minY, maxX, maxY } = boxOf(points)
  return [(minX + maxX) / 2, (minY + maxY) / 2]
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
