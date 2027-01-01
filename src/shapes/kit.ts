import type { Polygon } from '../plan'
import type { Volume } from './types'

/** Upright prisms between two heights. */
export interface Block {
  polygons: readonly Polygon[]
  low: number
  high: number
  /** How much wider the polygons are made, on every side. */
  wider?: number
  /** What is outside of all of these is left out. */
  within?: readonly Polygon[]
}

/** Goes through everything around a height. */
export const across = (polygon: Polygon, height: number): Block => ({ polygons: [polygon], low: height - 1, high: height + 1 })

/** What can be taken from a block: another one, or a closed volume of any form, such as all that is above a ceiling. */
export type Cutter = Block | Volume

/** A block, less some others. */
export interface Part {
  block: Block
  without: readonly Cutter[]
}

/** Makes closed volumes. Nothing stays in the memory of the geometry library between two calls. */
export interface Kit {
  /** Whether everything that it carves leaves the place to something else. */
  isLimited: boolean
  /** A block or a volume, less the parts that the others take from it. Null when nothing is left. */
  carve(block: Cutter, taken?: readonly Cutter[]): Volume | null
  /** The same for several blocks, such as the layers of a wall, less the same parts. */
  carveEach(blocks: readonly Cutter[], taken: readonly Cutter[]): Array<Volume | null>
  /** Several parts as one volume, less what the others take from all of them. Null when nothing is left. */
  compose(parts: readonly Part[], taken: readonly Cutter[]): Volume | null
  /** A closed surface given triangle by triangle, without its triangles that have no area. */
  close(surface: Surface): Volume
  /** Closed surfaces and blocks as one volume, whether they overlap, touch or are apart. */
  unite(surfaces: readonly Surface[], blocks: readonly Block[]): Volume
}

/** A closed surface given triangle by triangle. */
export type Surface = readonly [positions: number[], indices: number[]]

/** A kit whose volumes all leave their place to others, such as those of a wall that ends under a roof. */
export const limited = (kit: Kit, by: readonly Cutter[]): Kit => (by.length === 0 ? kit : {
  ...kit, isLimited: true,
  carve: (block, taken = []) => kit.carve(block, [...taken, ...by]),
  carveEach: (blocks, taken) => kit.carveEach(blocks, [...taken, ...by]),
  compose: (parts, taken) => kit.compose(parts, [...taken, ...by]),
})

/** Closed volumes with one look as one volume. They must not overlap. */
export function together(volumes: readonly (Volume | null)[]): Volume | null {
  const all = volumes.filter((volume) => volume !== null)
  if (all.length < 2) return all[0] ?? null
  const positions = new Float32Array(all.reduce((total, one) => total + one.positions.length, 0))
  const indices = new Uint32Array(all.reduce((total, one) => total + one.indices.length, 0))
  let [at, from] = [0, 0]
  for (const one of all) {
    positions.set(one.positions, at)
    for (const index of one.indices) indices[from++] = at / 3 + index
    at += one.positions.length
  }
  return { positions, indices }
}
