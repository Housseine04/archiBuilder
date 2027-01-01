import type { Spot } from '../../roofs'
import { dot, type Face } from './faces'

/** Faces sorted once for all directions of sight: those in one plane, and those on both sides of it. Nothing is nearer than what hides it. */
export interface Tree {
  normal: Spot
  faces: Face[]
  front: Tree | null
  back: Tree | null
}

/** In metres: the places of the volumes are kept with seven figures. */
const NEAR = 1e-4
/** How many planes are tried, to cut few faces. */
const TRIED = 12

export function treeOf(faces: readonly Face[]): Tree | null {
  const [first, ...others] = faces.length > 0 ? dividedBest(faces) : []
  if (!first) return null
  const { on, front, back } = divided(first, others)
  return { normal: first.normal, faces: on, front: treeOf(front), back: treeOf(back) }
}

/** The faces as one sees them, from the farthest to the nearest, without those that turn their back. `towards` goes to the eye. */
export function seenFrom(tree: Tree | null, towards: Spot): Face[] {
  if (!tree) return []
  const isFront = dot(tree.normal, towards) > 0
  const [far, near] = isFront ? [tree.back, tree.front] : [tree.front, tree.back]
  return [...seenFrom(far, towards), ...tree.faces.filter(({ normal }) => dot(normal, towards) > 1e-6), ...seenFrom(near, towards)]
}

/** The same faces, the one whose plane cuts the fewest others first. */
function dividedBest(faces: readonly Face[]): Face[] {
  const step = Math.max(1, Math.floor(faces.length / TRIED))
  let [best, least] = [0, Infinity]
  for (let i = 0; i < faces.length && least > 0; i += step) {
    const level = dot(faces[i]!.normal, faces[i]!.points[0]!)
    const cuts = faces.filter((face) => {
      const away = face.points.map((point) => dot(faces[i]!.normal, point) - level)
      return Math.min(...away) < -NEAR && Math.max(...away) > NEAR
    }).length
    if (cuts < least) [best, least] = [i, cuts]
  }
  return [faces[best]!, ...faces.slice(0, best), ...faces.slice(best + 1)]
}

/** What is in the plane of a face keeps its order, so that a window stays over the slope in which it is. */
function divided(face: Face, others: readonly Face[]): { on: Face[]; front: Face[]; back: Face[] } {
  const { normal } = face
  const level = dot(normal, face.points[0]!)
  const [on, front, back]: [Face[], Face[], Face[]] = [[face], [], []]
  for (const other of others) {
    const away = other.points.map((point) => dot(normal, point) - level)
    const [low, high] = [Math.min(...away), Math.max(...away)]
    if (low > -NEAR && high < NEAR) on.push(other)
    else if (low > -NEAR) front.push(other)
    else if (high < NEAR) back.push(other)
    else {
      front.push(...part(other, away, 1))
      back.push(...part(other, away, -1))
    }
  }
  return { on: inOrder(on), front, back }
}

const RANK = { roof: 0, wall: 0, glass: 1 } satisfies Record<Face['looks'], number>
const inOrder = (faces: Face[]) => faces.toSorted((a, b) => RANK[a.looks] - RANK[b.looks])

/** What is left of a face on one side of a plane. The cut itself is not a line. */
function part(face: Face, away: readonly number[], side: 1 | -1): Face[] {
  const points: Spot[] = []
  const lines: boolean[] = []
  for (const [i, point] of face.points.entries()) {
    const k = (i + 1) % face.points.length
    const [here, there] = [away[i]! * side, away[k]! * side]
    const isIn = here >= -NEAR
    if (isIn) {
      points.push(point)
      lines.push(there >= -NEAR || here > NEAR ? face.lines[i]! : false)
    }
    if ((here > NEAR && there < -NEAR) || (here < -NEAR && there > NEAR)) {
      const to = face.points[k]!
      const share = here / (here - there)
      points.push(point.map((value, axis) => value + (to[axis]! - value) * share) as unknown as Spot)
      lines.push(here < 0 && face.lines[i]!)
    }
  }
  return points.length < 3 ? [] : [{ ...face, points, lines }]
}
