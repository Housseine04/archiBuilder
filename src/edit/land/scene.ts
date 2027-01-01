import { flatten } from '../../core/path'
import type { Id, Point, Project } from '../../core/types'
import { area, boxOf, contains, type Polygon } from '../../plan/polygon'
import { nearestOn } from '../plane'
import { sceneOf, type Edge, type Scene } from '../scene'
import type { Touch } from '../types'
import { isClosed, isDig, partsOf, pathOf } from './parts'
import { clearOf } from './plan'
import type { LandPart } from './types'

/** A part as a hand can touch it. */
interface Placed {
  part: LandPart
  line: Point[]
  /** Only what is inside an outline that belongs to it. The plot is touched by its line, as everything else is inside. */
  body: Polygon | null
}

interface LandScene extends Scene {
  parts: Placed[]
}

const scenes = new WeakMap<Project, Map<Id | null, LandScene>>()

/** The building on one of its storeys, with the land around it: the hand holds on to both. */
export function landScene(project: Project, storey: Id | null): LandScene {
  const known = scenes.get(project) ?? new Map<Id | null, LandScene>()
  scenes.set(project, known)
  const scene = known.get(storey) ?? makeScene(project, storey)
  known.set(storey, scene)
  return scene
}

function makeScene(project: Project, storey: Id | null): LandScene {
  const building = sceneOf(project, storey ?? '')
  const parts = partsOf(project).map((part): Placed => {
    const points = flatten(pathOf(part), isClosed(part))
    const line = isClosed(part) ? [...points, points[0]!] : points
    return { part, line, body: isDig(part) ? clearOf(project, part) : part.kind === 'flat' ? { outer: points, holes: [] } : null }
  })
  return {
    ...building, parts,
    corners: [...building.corners, ...parts.flatMap(({ part }) => pathOf(part).points.map((at) => ({ at, owner: part.id })))],
    edges: [...building.edges, ...parts.flatMap(({ part, line }) => edgesOf(line, part.id))],
  }
}

const edgesOf = (line: readonly Point[], owner: Id): Edge[] => line.slice(1).map((to, i) => ({ from: line[i]!, to, owner, box: boxOf([line[i]!, to]) }))

/** The parts under a point: a mark on the line that is touched first, then what is dug, then the flat areas, the smallest first. */
export function partsAt({ parts }: LandScene, { at, reach }: Touch): LandPart[] {
  return parts.flatMap(({ part, line, body }) => {
    const gap = line.length === 1 ? Math.hypot(at[0] - line[0]![0], at[1] - line[0]![1]) : Math.min(...line.slice(1).map((to, i) => nearestOn(at, line[i]!, to).gap))
    if (gap <= reach) return [{ part, order: [part.kind === 'point' ? 0 : part.kind === 'plot' ? 2 : 1, gap] }]
    return body && contains(body, at) ? [{ part, order: [isDig(part) ? 3 : 4, area(body)] }] : []
  }).sort((a, b) => a.order[0]! - b.order[0]! || a.order[1]! - b.order[1]!).map(({ part }) => part)
}
