/** Closed volumes for the library, in metres, z up. Every face turns anticlockwise seen from outside. */
export interface Mesh {
  positions: number[]
  indices: number[]
}

export type Spot = readonly [x: number, y: number, z: number]

/**
 * A closed skin over a sequence of rings with the same number of points. Each ring turns anticlockwise for someone
 * who looks back at it from the next one. A flat cap closes each end, unless `endless` joins the last ring to the first.
 * A ring of one point makes a tip.
 */
export function loft(rings: ReadonlyArray<readonly Spot[]>, endless = false): Mesh {
  const positions: number[] = []
  const indices: number[] = []
  const starts = rings.map((ring) => {
    const start = positions.length / 3
    for (const spot of ring) positions.push(...spot)
    return start
  })
  for (let level = 0; level < rings.length - (endless ? 0 : 1); level++) {
    const other = (level + 1) % rings.length
    const [below, above] = [starts[level]!, starts[other]!]
    const [m, n] = [rings[level]!.length, rings[other]!.length]
    for (let i = 0, count = Math.max(m, n); i < count; i++) {
      const next = (i + 1) % count
      if (m > 1) indices.push(below + i, below + next, above + (n > 1 ? next : 0))
      if (n > 1) indices.push(below + (m > 1 ? i : 0), above + next, above + i)
    }
  }
  if (endless) return { positions, indices }
  for (let i = 1; i + 1 < rings[0]!.length; i++) indices.push(0, i + 1, i)
  for (let i = 1, top = starts.at(-1)!; i + 1 < rings.at(-1)!.length; i++) indices.push(top, top + i, top + i + 1)
  return { positions, indices }
}

export function join(...meshes: Mesh[]): Mesh {
  const positions: number[] = []
  const indices: number[] = []
  for (const mesh of meshes) {
    const start = positions.length / 3
    for (const value of mesh.positions) positions.push(value)
    for (const index of mesh.indices) indices.push(start + index)
  }
  return { positions, indices }
}

/** `change` moves, turns or bends. A mirror would turn the volume inside out: use `mirror`. */
export function bend(mesh: Mesh, change: (spot: Spot) => Spot): Mesh {
  const positions: number[] = []
  for (let i = 0; i < mesh.positions.length; i += 3) {
    positions.push(...change([mesh.positions[i]!, mesh.positions[i + 1]!, mesh.positions[i + 2]!]))
  }
  return { positions, indices: mesh.indices }
}

export const move = (mesh: Mesh, x: number, y: number, z = 0): Mesh => bend(mesh, (p) => [p[0] + x, p[1] + y, p[2] + z])

/** Anticlockwise around an axis through the origin, in degrees. Around x, a negative angle leans the top towards +y. */
export function turn(mesh: Mesh, axis: 'x' | 'y' | 'z', degrees: number): Mesh {
  const [c, s] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)]
  if (axis === 'z') return bend(mesh, ([x, y, z]) => [c * x - s * y, s * x + c * y, z])
  if (axis === 'x') return bend(mesh, ([x, y, z]) => [x, c * y - s * z, s * y + c * z])
  return bend(mesh, ([x, y, z]) => [c * x + s * z, y, c * z - s * x])
}

/** Left becomes right. */
export function mirror({ positions, indices }: Mesh): Mesh {
  return {
    positions: positions.map((value, i) => (i % 3 === 0 ? -value : value)),
    indices: indices.map((_, i) => indices[i - (i % 3) + ((3 - (i % 3)) % 3)]!),
  }
}
