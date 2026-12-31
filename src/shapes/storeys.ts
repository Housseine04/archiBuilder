import { memo } from '../core/memo'
import type { Id, Point, Project, Wall } from '../core/types'
import { flatten, pointAt, pathLength, type WallShape } from '../plan'
import { arrange, edgesOf, type Line } from '../plan/arrangement'
import { outlineOf } from '../plan/body'
import { shapesOf } from '../plan/joints'
import { contains } from '../plan/polygon'
import { elementsOf, storeyWalls, wallShapes, type StoreyWalls } from '../plan/walls'

/** Which faces of a wall are outdoors. */
export interface Sides {
  left: boolean
  right: boolean
}

export interface PlacedWall {
  shape: WallShape
  /** The faces and the limits between the layers, from left to right: distances to the left of the path. Empty while the wall cannot be shaped. */
  offsets: readonly number[]
}

/** How far from its face, and where along it, one looks at what is beside a wall. */
const BESIDE = 0.02
const SAMPLES = [0.1, 0.3, 0.5, 0.7, 0.9]

interface Joined {
  walls: StoreyWalls
  outdoors: Map<Id, Sides>
}

// The openings change nothing here, so a moved window does not join the walls of its storey again.
const kept = memo<Wall, Joined>()

function joinedWalls(project: Project, storey: Id): Joined {
  const all = elementsOf(project, storey, 'wall')
  const terraces = elementsOf(project, storey, 'room').filter(({ use }) => use === 'terrace')
  const make = () => {
    const walls = storeyWalls(project, storey)
    return { walls, outdoors: outdoorsOf(walls, terraces.map(({ at }) => at)) }
  }
  return all[0] ? kept(all[0], [project.assemblies, project.globals, project.levels, ...all, ...terraces], make) : make()
}

/** The walls of a storey, joined and cut by their openings. */
export function placedWalls(project: Project, storey: Id): Map<Id, PlacedWall> {
  const { walls } = joinedWalls(project, storey)
  const offsets = new Map(walls.bodies.map((body) => [body.id, body.offsets]))
  return new Map([...wallShapes(project, walls)].map(([id, shape]) => [id, { shape, offsets: offsets.get(id) ?? [] }]))
}

/**
 * For each external wall that can be shaped, the faces that are outdoors: those that look at a place that the walls
 * do not close, or that holds a terrace.
 */
export const outdoorSides = (project: Project, storey: Id): Map<Id, Sides> => joinedWalls(project, storey).outdoors

function outdoorsOf(storey: StoreyWalls, terraces: Point[]): Map<Id, Sides> {
  const external = storey.walls.filter((wall) => wall.external)
  if (external.length === 0) return new Map()
  const outlines = shapesOf(storey.bodies, storey.joints).map(outlineOf)
  const plan = arrange([
    ...outlines.flatMap(edgesOf),
    ...storey.incomplete.map(({ wall }): Line => ({ points: flatten(wall.path, false), closed: false })),
  ])
  const isOutdoors = (point: Point) => {
    const around = plan.faceAt(point)
    return !around || terraces.some((at) => contains(around, at))
  }
  return new Map(external.map((wall) => {
    const { offsets } = storey.bodies[storey.walls.indexOf(wall)]!
    const length = pathLength(wall.path)
    const looksOut = (offset: number) => {
      const seen = SAMPLES.flatMap((t) => {
        const { at, direction: [dx, dy] } = pointAt(wall.path, length * t)
        const point: Point = [at[0] - dy * offset, at[1] + dx * offset]
        return outlines.some((outline) => contains(outline, point)) ? [] : [isOutdoors(point)]
      })
      return seen.filter(Boolean).length * 2 > seen.length
    }
    return [wall.id, { left: looksOut(offsets[0]! + BESIDE), right: looksOut(offsets.at(-1)! - BESIDE) }]
  }))
}
