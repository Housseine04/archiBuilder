import type { Id, Point, Project } from '../core/types'
import { storeyPlan } from '../plan'

/** Corners closer than this are the same corner seen on two plans, in metres. */
const SAME = 0.06
/** Fewer common corners than this may be chance. */
const ENOUGH = 4

/** The move that lays one plan on another: the one that brings the most corners together. Null when they have nothing in common. */
export function moveOnto(corners: readonly Point[], others: readonly Point[]): Point | null {
  const counts = new Map<string, Point[]>()
  for (const [x, y] of corners) for (const [u, v] of others) {
    const move: Point = [u - x, v - y]
    const key = `${Math.round(move[0] / SAME)},${Math.round(move[1] / SAME)}`
    const there = counts.get(key)
    if (there) there.push(move)
    else counts.set(key, [move])
  }
  let best: { moves: Point[]; far: number } | null = null
  for (const key of counts.keys()) {
    const [i, j] = key.split(',').map(Number) as [number, number]
    const moves = [-1, 0, 1].flatMap((a) => [-1, 0, 1].flatMap((b) => counts.get(`${i + a},${j + b}`) ?? []))
    const far = Math.hypot(...middle(moves))
    if (!best || moves.length > best.moves.length || (moves.length === best.moves.length && far < best.far)) best = { moves, far }
  }
  if (!best || best.moves.length < ENOUGH) return null
  // Most plans agree to the millimetre once their figures are read, and the others to the centimetre.
  return best.moves.map((move) => ({ move, near: best.moves.filter((other) => Math.hypot(other[0] - move[0], other[1] - move[1]) < 0.002).length }))
    .sort((a, b) => b.near - a.near)[0]!.move
}

/** The corners of the walls and of the lifts of a storey, which the other plans show too. Walls of other storeys that go through it count. */
export function cornersOf(project: Project, storey: Id): Point[] {
  const shapes = storeyPlan(project, storey).walls
  return Object.values(project.elements).flatMap((element) => {
    if (element.type === 'lift') return element.storey === storey ? element.outline.points : []
    const shape = shapes.get(element.id)
    if (element.type !== 'wall' || !shape) return []
    return [...element.path.points, ...(shape?.ok && element.external ? shape.outline.outer : [])]
  })
}

const middle = (points: readonly Point[]): Point => [points.reduce((sum, [x]) => sum + x, 0) / points.length, points.reduce((sum, [, y]) => sum + y, 0) / points.length]
