import type { Id, Param, Project, Wall } from '../core/types'
import { resolve } from '../core/values'
import { outlineOf, widthOf, type Body, type Piece } from './body'
import { shapesOf } from './joints'
import { offsetsOf, thicknesses } from './layers'
import { causeOf, type Missing } from './missing'
import type { Polygon } from './polygon'
import type { StoreyWalls } from './walls'

/** What a wall has at its top, joined to what the walls around it have there. */
export interface Tops {
  /** Its part that is made of something else. */
  upper?: { body: Body; pieces: Piece[] }
  cap?: { outline: Polygon; thickness: number | undefined }
  /** The values without which a part of it cannot be drawn. */
  missing: Missing[]
}

/** The walls of a storey that are not the same up to their top. The others keep their faces. */
export function topsOf(project: Project, { walls, bodies, joints }: StoreyWalls): Map<Id, Tops> {
  const tops = new Map(walls.flatMap((wall): [Id, Tops][] => (wall.upper || wall.cap ? [[wall.id, { missing: [] }]] : [])))
  if (tops.size === 0) return tops

  const uppers = bodies.map((body, i): Body => {
    const { id, upper } = walls[i]!
    const found = upper && thicknesses(project, upper.assembly)
    if (!found) return body
    if ('missing' in found) tops.get(id)!.missing.push(...found.missing)
    return 'missing' in found ? body : facing(body, offsetsOf(upper.flush, placeOf(body, upper.flush), found.values))
  })
  const cut = uppers.some((body, i) => body !== bodies[i]) ? shapesOf(uppers, joints) : []
  uppers.forEach((body, i) => {
    if (body !== bodies[i]) tops.get(body.id)!.upper = { body, pieces: cut[i]! }
  })

  const capped = uppers.map((body, i): Body => {
    const { id, cap } = walls[i]!
    // While it is not known how far it goes, it ends at the face of the wall.
    const past = (side: 'left' | 'right') => (cap?.[side] && read(project, cap[side], id, side, tops.get(id)!.missing)) ?? 0
    return cap ? facing(body, [body.offsets[0]! + past('left'), body.offsets.at(-1)! - past('right')]) : body
  })
  if (capped.every((body, i) => body === uppers[i])) return tops
  const covers = shapesOf(capped, joints)
  walls.forEach(({ id, cap }, i) => {
    const top = tops.get(id)
    if (cap && top) top.cap = { outline: outlineOf(covers[i]!), thickness: read(project, cap.thickness, id, 'thickness', top.missing) }
  })
  return tops
}

function read(project: Project, param: Param, id: Id, field: string, missing: Missing[]): number | undefined {
  const value = resolve(project, param)
  if (value === undefined) missing.push(causeOf(project, param, { in: 'elements', id, field: ['cap', field] }))
  return value
}

/** How far to the left of its path a face of a wall, or its middle, is. */
function placeOf({ offsets }: Body, line: Wall['line']): number {
  const [left, right] = [offsets[0]!, offsets.at(-1)!]
  return line === 'left' ? left : line === 'right' ? right : (left + right) / 2
}

/** The same wall between other faces. What it loses in thickness does not take it away from the walls that it stops at. */
const facing = (body: Body, offsets: readonly number[]): Body => ({ ...body, offsets, leftOut: Math.max(0, widthOf(body) - widthOf({ offsets })) })
