/** Faces that meet at a smaller angle than this are one curved surface. People have few faces, and not one corner of them is sharp. */
const SHARP = Math.cos((32 * Math.PI) / 180)
const SHARP_ON_PEOPLE = Math.cos((50 * Math.PI) / 180)

export interface Skin {
  positions: Float32Array
  /** Four numbers for each vertex, 32767 for 1. The last one is not used. */
  normals: Int16Array
  triangles: Uint32Array
  /** The ends of every sharp edge, six numbers each. */
  edges: Float32Array
}

/** Prepares a closed volume for display: flat faces keep sharp corners, round ones become smooth. */
export function skinOf(positions: Float32Array, indices: Uint32Array, isPerson = false): Skin {
  const limit = isPerson ? SHARP_ON_PEOPLE : SHARP
  const faces = indices.length / 3
  const count = positions.length / 3

  // The normal of each face, as long as twice its area.
  const flat = new Float32Array(faces * 3)
  const unit = new Float32Array(faces * 3)
  const start = new Uint32Array(count + 1)
  for (let f = 0; f < faces; f++) {
    const [a, b, c] = [indices[f * 3]! * 3, indices[f * 3 + 1]! * 3, indices[f * 3 + 2]! * 3]
    const [ax, ay, az] = [positions[a]!, positions[a + 1]!, positions[a + 2]!]
    const [ux, uy, uz] = [positions[b]! - ax, positions[b + 1]! - ay, positions[b + 2]! - az]
    const [vx, vy, vz] = [positions[c]! - ax, positions[c + 1]! - ay, positions[c + 2]! - az]
    const [x, y, z] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
    const size = Math.hypot(x, y, z) || 1
    flat.set([x, y, z], f * 3)
    unit.set([x / size, y / size, z / size], f * 3)
    for (const corner of [a, b, c]) start[corner / 3 + 1]!++
  }
  for (let v = 0; v < count; v++) start[v + 1]! += start[v]!

  // The faces around each vertex.
  const around = new Uint32Array(indices.length)
  const next = start.slice(0, count)
  for (let i = 0; i < indices.length; i++) around[next[indices[i]!]!++] = (i / 3) | 0

  const smooth = (f: number, g: number) =>
    unit[f * 3]! * unit[g * 3]! + unit[f * 3 + 1]! * unit[g * 3 + 1]! + unit[f * 3 + 2]! * unit[g * 3 + 2]! > limit

  const outPositions: number[] = []
  const outNormals: number[] = []
  const triangles = new Uint32Array(indices.length)
  /** For each vertex, the copies already made: a copy, then the next one. */
  const first = new Int32Array(count).fill(-1)
  const following: number[] = []
  for (let i = 0; i < indices.length; i++) {
    const vertex = indices[i]!
    const face = (i / 3) | 0
    let [x, y, z] = [0, 0, 0]
    for (let k = start[vertex]!; k < start[vertex + 1]!; k++) {
      const other = around[k]!
      if (other !== face && !smooth(face, other)) continue
      x += flat[other * 3]!
      y += flat[other * 3 + 1]!
      z += flat[other * 3 + 2]!
    }
    const size = Math.hypot(x, y, z) / 8191 || 1
    const [nx, ny, nz] = [Math.round(x / size) * 4, Math.round(y / size) * 4, Math.round(z / size) * 4]
    let copy = first[vertex]!
    while (copy >= 0 && (outNormals[copy * 4] !== nx || outNormals[copy * 4 + 1] !== ny || outNormals[copy * 4 + 2] !== nz)) copy = following[copy]!
    if (copy < 0) {
      copy = outPositions.length / 3
      outPositions.push(positions[vertex * 3]!, positions[vertex * 3 + 1]!, positions[vertex * 3 + 2]!)
      outNormals.push(nx, ny, nz, 0)
      following.push(first[vertex]!)
      first[vertex] = copy
    }
    triangles[i] = copy
  }

  const edges: number[] = []
  for (let i = 0; i < indices.length; i++) {
    const face = (i / 3) | 0
    const from = indices[i]!
    const to = indices[i % 3 === 2 ? i - 2 : i + 1]!
    let sharp = true
    for (let k = start[from]!; k < start[from + 1]!; k++) {
      const other = around[k]!
      if (other === face) continue
      const at = other * 3
      const shared = to === indices[at] || to === indices[at + 1] || to === indices[at + 2]
      // Each edge is seen from both of its faces and drawn once.
      if (shared && (other < face || smooth(face, other))) sharp = false
    }
    if (!sharp || (flat[face * 3] === 0 && flat[face * 3 + 1] === 0 && flat[face * 3 + 2] === 0)) continue
    for (const v of [from, to]) edges.push(positions[v * 3]!, positions[v * 3 + 1]!, positions[v * 3 + 2]!)
  }

  return { positions: new Float32Array(outPositions), normals: new Int16Array(outNormals), triangles, edges: new Float32Array(edges) }
}
