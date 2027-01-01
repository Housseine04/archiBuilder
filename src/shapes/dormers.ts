import { capital } from '../core/french'
import { roofOpeningName, roofValueName } from '../core/roof'
import type { Opening, Point, Project, Roof, RoofDormer } from '../core/types'
import { contains, type Polygon } from '../plan/polygon'
import { makeRoof, roofOf, type BuiltRoof, type Dormer } from '../roofs'
import { SKIN } from './display'
import { windowPieces, type Hole } from './joinery'
import type { Block, Cutter, Kit } from './kit'
import { looksOf, missingValues, readingOf } from './reading'
import { ribbon } from './ribbon'
import type { Piece, Shape } from './types'
import { within } from './within'

/** The window in the front of a dormer. Its path runs along the front, seen from outside from left to right, with the dormer on its left. */
export interface DormerWindow {
  dormer: Dormer
  opening: Opening
  hole: Hole
  /** Thickness of the front. */
  walls: number
  /** Through the whole front. */
  polygon: Polygon
}

/** How far a window that is flush with the edge of its front can pass it by calculation. */
const NEAR = 1e-6
/** Under the ridge, further than any roof goes, in metres. */
const DEEPEST = 1000

/** The windows of the dormers of a roof. `left` says in French why some are not there. */
export function dormerWindows(project: Project, roof: Roof, dormers: readonly Dormer[]): { windows: DormerWindow[]; left: string[] } {
  const windows: DormerWindow[] = []
  const left: string[] = []
  for (const [i, one] of (roof.openings ?? []).entries()) {
    const dormer = dormers.find(({ id }) => id === one.id)
    if (one.kind !== 'dormer' || !one.window || !dormer) continue
    const read = readingOf(project)
    const value = (field: 'position' | 'sill' | 'width' | 'height') => read.value(one.window![field], roofValueName(roof, ['openings', i, 'window', field])!)
    const [position, sill, width, height] = [value('position'), value('sill'), value('width'), value('height')]
    const walls = read.value(one.walls, '')
    const [name, to] = [capital(roofOpeningName(one)), position + width]
    if (read.unknown.length > 0) left.push(`${name} n'est pas encore percée : ${missingValues(read.unknown)}.`)
    else if (!isInside(dormer, [position, to], [sill, sill + height])) left.push(`${name} n'est pas percée : sa fenêtre dépasse de sa face avant.`)
    else {
      const [[ax, ay, foot], [bx, by]] = [dormer.face[0]!, dormer.face[1]!]
      const path = { points: [[ax, ay], [bx, by]] as Point[] }
      windows.push({
        dormer, walls, opening: openingOf(roof, one, one.window), polygon: ribbon(path, position, to, walls, 0)!,
        hole: { path, from: position, to, lean: [0, 0], low: foot + sill, high: foot + sill + height },
      })
    }
  }
  return { windows, left }
}

/** The layers of a sloped roof with the finish of its edge: as for a floor, a thin skin of each layer itself. */
function withEdge(roof: Roof, { surfaces, lines }: BuiltRoof, pieces: readonly Piece[], kit: Kit): Piece[] {
  if (roof.edge === undefined) return [...pieces]
  const ridge = Math.max(...lines.flatMap(({ from, to }) => [from[2], to[2]]))
  const outside = within([surfaces.flatMap((surface) => surface.map(({ polygon }) => polygon))], ([around]) => around! > 0).map(({ outer }): Polygon => ({ outer, holes: [] }))
  const inside: Block = { polygons: outside, wider: -SKIN, low: ridge - DEEPEST, high: ridge + 1 }
  return pieces.flatMap((piece): Piece[] => {
    const skin = piece.role === 'layer' ? kit.carve(piece, [inside]) : null
    const rest = skin && kit.carve(piece, [skin])
    return skin ? [...(rest ? [{ ...piece, ...rest }] : []), { ...piece, ...skin, finish: roof.edge!, behind: piece.finish }] : [piece]
  })
}

/** A sloped roof with the finish of its edge and the windows of its dormers. */
export function makeSloped(project: Project, roof: Roof, kit: Kit): Shape {
  const shape = makeRoof(project, roof)
  const answer = roofOf(project, roof)
  if (!answer.ok) return shape
  const { windows, left } = dormerWindows(project, roof, answer.made.dormers)
  const carved = (piece: Piece, ...taken: Cutter[]): Piece[] => {
    const volume = kit.carve(piece, taken)
    return volume ? [{ ...piece, ...volume }] : []
  }
  return {
    ...shape, incomplete: [...shape.incomplete, ...left],
    pieces: withEdge(roof, answer.made, shape.pieces, kit).flatMap((piece): Piece[] => {
      const window = windows.find(({ dormer }) => dormer.front.positions === piece.positions)
      if (!window) return kit.isLimited ? carved(piece) : [piece]
      const { opening, hole, walls, polygon } = window
      return [
        ...carved(piece, { polygons: [polygon], low: hole.low, high: hole.high }),
        ...windowPieces(project, opening, hole, { left: walls, right: 0 }, looksOf(project, opening.finish), kit).filter((one) => one !== null),
      ]
    }),
  }
}

const openingOf = ({ id: wall, storey }: Roof, { id }: RoofDormer, window: NonNullable<RoofDormer['window']>): Opening =>
  ({ id, type: 'opening', storey, wall, kind: 'window', ...window })

/** Whether a rectangle is inside the front of a dormer, in distances from its lowest left corner. */
function isInside({ face }: Dormer, [from, to]: [number, number], [low, high]: [number, number]): boolean {
  const [[ax, ay, foot]] = [face[0]!]
  const flat: Polygon = { outer: face.map(([x, y, z]): Point => [Math.hypot(x - ax, y - ay), z - foot]), holes: [] }
  const corners: Point[] = [[from, low], [to, low], [to, high], [from, high]]
  return corners.every((corner) => contains(flat, corner, NEAR))
}
