import { Color, ShapeUtils, SRGBColorSpace, Vector2 } from 'three'
import type { Finish, Id } from '../core/types'
import type { Polygon } from '../plan'
import type { Piece, Shape } from '../shapes/types'
import type { Painted } from './batch'
import { GLASS_TINT, NEUTRAL } from './constants'
import { skinOf, type Skin } from './crease'
import { HATCHED, type Looks } from './looks'

/** What is drawn together. `glass` also holds the outlines that wait for a height: neither they nor the linings throw a shadow. */
export type Kind = 'body' | 'item' | 'person' | 'glass' | 'lining'
export const KINDS: readonly Kind[] = ['body', 'item', 'person', 'glass', 'lining']

/** The pieces of a shape with their colours, and the looks taken for them. `level` is the floor of its storey. */
export function paintShape(shape: Shape, level: number, finishes: ReadonlyMap<Id, Finish>, looks: Looks): { sorted: Record<Kind, Painted[]>; used: number[] } {
  const sorted: Record<Kind, Painted[]> = { body: [], item: [], person: [], glass: [], lining: [] }
  const used: number[] = []

  function paintOf(piece: Piece, finish: Finish | undefined): Painted['paint'] {
    const colour = piece.colour ?? finish?.colour ?? (piece.role === 'glass' ? GLASS_TINT : NEUTRAL)
    const { r, g, b } = rgb(colour)
    if (shape.incomplete.length > 0) return [r, g, b, HATCHED]
    const look = looks.take({ pattern: finish?.pattern ?? 'plain', colour })
    used.push(look)
    return [r, g, b, look]
  }

  const coping = shape.type === 'wall' ? shape.pieces.find(({ role }) => role === 'lining') : undefined
  const top = coping && lowest(coping)
  for (const piece of shape.pieces) {
    const finish = piece.finish === null ? undefined : finishes.get(piece.finish)
    const kind = shape.isPerson ? 'person' : shape.type === 'item' ? 'item' : piece.role === 'lining' ? 'lining' : piece.role === 'glass' || finish?.pattern === 'glass' ? 'glass' : 'body'
    const skin = skinOf(piece.positions, piece.indices, shape.isPerson)
    sorted[kind].push({ ...skin, ...(top !== undefined && piece !== coping && { edges: without(skin.edges, top) }), paint: paintOf(piece, finish) })
  }
  if (shape.outline) sorted.glass.push({ ...flatSkin(shape.outline.polygon, shape.outline.z ?? level), paint: [0, 0, 0, HATCHED] })
  return { sorted, used }
}

const lowest = ({ positions }: Piece) => positions.reduce((low, value, i) => (i % 3 === 2 ? Math.min(low, value) : low), Infinity)

/** The edges of the layers under a coping, which would show through it from far away. */
const without = (edges: Float32Array, height: number) => edges.filter((_, i) => {
  const edge = i - (i % 6)
  return Math.abs(edges[edge + 2]! - height) > 1e-4 || Math.abs(edges[edge + 5]! - height) > 1e-4
})

const colours = new Map<string, { r: number; g: number; b: number }>()

function rgb(style: string) {
  const known = colours.get(style)
  if (known) return known
  const hex = new Color(style).getHex(SRGBColorSpace)
  const value = { r: hex >> 16, g: (hex >> 8) & 255, b: hex & 255 }
  colours.set(style, value)
  return value
}

/** A polygon at one height, seen from above. */
function flatSkin({ outer, holes }: Polygon, z: number): Skin {
  const rings = [outer, ...holes]
  const spots = rings.flat()
  const [contour, ...inside] = rings.map((ring) => ring.map(([x, y]) => new Vector2(x, y)))
  const triangles = new Uint32Array(ShapeUtils.triangulateShape(contour!, inside).flat())
  const positions = new Float32Array(spots.flatMap(([x, y]) => [x, y, z + 0.01]))
  const normals = new Int16Array(spots.length * 4)
  for (let i = 0; i < spots.length; i++) normals[i * 4 + 2] = 32764
  return { positions, normals, triangles, edges: new Float32Array(0) }
}
