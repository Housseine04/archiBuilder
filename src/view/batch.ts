import { BufferAttribute, BufferGeometry, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, type TypedArray } from 'three'
import type { Id } from '../core/types'
import type { Skin } from './crease'

/** One piece ready for display: its colour in sRGB bytes and the number of its look. */
export type Painted = Skin & { paint: readonly [red: number, green: number, blue: number, look: number] }

interface Place {
  start: number
  /** The room kept for it, which can be more than it uses. */
  room: number
}

interface Entry {
  vertices: Place
  corners: Place
  edges: Place
}

const CORNERS = 3
const EDGE = 6
/** Room kept for additions when a batch is built again. */
const SPARE = 1.3

/**
 * Many shapes in one geometry, drawn together. Replacing one shape writes only its own part of the memory:
 * in the same place when it fits, at the end otherwise. What is left behind becomes empty triangles
 * until the batch is packed again.
 */
export interface Batch {
  faces: BufferGeometry
  /** Rectangles for the shader of the lines. Null when this batch shows no lines. */
  lines: InstancedBufferGeometry | null
  readonly empty: boolean
  put(id: Id, pieces: readonly Painted[]): void
  remove(id: Id): void
  hide(id: Id, hidden: boolean): void
  dispose(): void
}

export function createBatch(withLines: boolean, onRebuild: () => void): Batch {
  const entries = new Map<Id, Entry>()
  /** What was taken out of the hidden shapes. */
  const kept = new Map<Id, { corners: Uint32Array; edges: Float32Array }>()
  let faces = new BufferGeometry()
  let lines: InstancedBufferGeometry | null = withLines ? linesGeometry(new Float32Array(0)) : null
  let positions = new Float32Array(0)
  let normals = new Int16Array(0)
  let paints = new Uint8Array(0)
  let corners = new Uint32Array(0)
  let edges = new Float32Array(0)
  const used = { vertices: 0, corners: 0, edges: 0 }

  const attribute = (name: string) => faces.getAttribute(name) as BufferAttribute
  const touch = (target: BufferAttribute | InstancedInterleavedBuffer, start: number, count: number) => {
    if (count === 0) return
    target.addUpdateRange(start, count)
    target.needsUpdate = true
  }
  const edgeBuffer = () => (lines!.getAttribute('from') as InterleavedBufferAttribute).data as InstancedInterleavedBuffer

  function build(room: { vertices: number; corners: number; edges: number }) {
    const old = { positions, normals, paints, corners, edges }
    positions = new Float32Array(room.vertices * 3)
    normals = new Int16Array(room.vertices * 4)
    paints = new Uint8Array(room.vertices * 4)
    corners = new Uint32Array(room.corners)
    edges = new Float32Array(withLines ? room.edges : 0)
    const next = { vertices: 0, corners: 0, edges: 0 }
    for (const [id, entry] of entries) {
      const { vertices, corners: c, edges: e } = entry
      positions.set(old.positions.subarray(vertices.start * 3, (vertices.start + vertices.room) * 3), next.vertices * 3)
      normals.set(old.normals.subarray(vertices.start * 4, (vertices.start + vertices.room) * 4), next.vertices * 4)
      paints.set(old.paints.subarray(vertices.start * 4, (vertices.start + vertices.room) * 4), next.vertices * 4)
      const shift = next.vertices - vertices.start
      const hidden = kept.get(id)
      for (let i = 0; i < c.room; i++) {
        corners[next.corners + i] = old.corners[c.start + i]! + shift
        if (hidden) hidden.corners[i]! += shift
      }
      edges.set(old.edges.subarray(e.start, e.start + e.room), next.edges)
      Object.assign(entry, {
        vertices: { start: next.vertices, room: vertices.room }, corners: { start: next.corners, room: c.room }, edges: { start: next.edges, room: e.room },
      })
      next.vertices += vertices.room
      next.corners += c.room
      next.edges += e.room
    }
    Object.assign(used, next)
    faces.dispose()
    faces = new BufferGeometry()
    faces.setAttribute('position', new BufferAttribute(positions, 3))
    faces.setAttribute('normal', new BufferAttribute(normals, 4, true))
    faces.setAttribute('paint', new BufferAttribute(paints, 4, true))
    faces.setIndex(new BufferAttribute(corners, 1))
    if (withLines) {
      lines!.dispose()
      lines = linesGeometry(edges)
    }
    onRebuild()
  }

  /** The same place when the new content fits, otherwise a new one at the end. */
  const placed = (old: Place | undefined, count: number, kind: keyof typeof used): Place => {
    if (old && count <= old.room && count * 2 >= old.room) return old
    const place = { start: used[kind], room: count }
    used[kind] += count
    return place
  }

  function clear({ corners: c, edges: e }: Entry) {
    corners.fill(0, c.start, c.start + c.room)
    touch(faces.index as BufferAttribute, c.start, c.room)
    if (!withLines) return
    edges.fill(0, e.start, e.start + e.room)
    touch(edgeBuffer(), e.start, e.room)
  }

  const remove = (id: Id) => {
    const entry = entries.get(id)
    if (!entry) return
    clear(entry)
    entries.delete(id)
    kept.delete(id)
  }

  return {
    get faces() { return faces },
    get lines() { return lines },
    get empty() { return entries.size === 0 },
    put(id, pieces) {
      const need = { vertices: 0, corners: 0, edges: 0 }
      for (const piece of pieces) {
        need.vertices += piece.positions.length / 3
        need.corners += piece.triangles.length
        if (withLines) need.edges += piece.edges.length
      }
      if (need.corners === 0) return remove(id)
      kept.delete(id)
      const old = entries.get(id)
      if (old) clear(old)
      const fits = (kind: 'vertices' | 'corners' | 'edges', most: number) => {
        const room = old?.[kind].room ?? 0
        return (need[kind] <= room && need[kind] * 2 >= room) || used[kind] + need[kind] <= most
      }
      if (!fits('vertices', positions.length / 3) || !fits('corners', corners.length) || !fits('edges', edges.length)) {
        entries.delete(id)
        const total = { ...need }
        for (const entry of entries.values()) for (const kind of ['vertices', 'corners', 'edges'] as const) total[kind] += entry[kind].room
        const spare = (count: number, unit: number) => Math.ceil((count * SPARE) / unit) * unit + unit * 32
        build({ vertices: spare(total.vertices, 1), corners: spare(total.corners, CORNERS), edges: spare(total.edges, EDGE) })
      }
      const before = entries.get(id)
      const entry: Entry = {
        vertices: placed(before?.vertices, need.vertices, 'vertices'),
        corners: placed(before?.corners, need.corners, 'corners'),
        edges: placed(before?.edges, need.edges, 'edges'),
      }
      entries.set(id, entry)

      let [v, c, e] = [entry.vertices.start, entry.corners.start, entry.edges.start]
      for (const piece of pieces) {
        const count = piece.positions.length / 3
        positions.set(piece.positions, v * 3)
        normals.set(piece.normals, v * 4)
        for (let i = 0; i < count; i++) paints.set(piece.paint, (v + i) * 4)
        for (let i = 0; i < piece.triangles.length; i++) corners[c + i] = piece.triangles[i]! + v
        if (withLines) edges.set(piece.edges, e)
        v += count
        c += piece.triangles.length
        e += piece.edges.length
      }
      touch(attribute('position'), entry.vertices.start * 3, need.vertices * 3)
      touch(attribute('normal'), entry.vertices.start * 4, need.vertices * 4)
      touch(attribute('paint'), entry.vertices.start * 4, need.vertices * 4)
      touch(faces.index as BufferAttribute, entry.corners.start, entry.corners.room)
      // A corner that is not used repeats the first vertex, and its triangle has no surface.
      corners.fill(entry.vertices.start, c, entry.corners.start + entry.corners.room)
      faces.setDrawRange(0, used.corners)
      if (withLines) {
        touch(edgeBuffer(), entry.edges.start, entry.edges.room)
        lines!.instanceCount = used.edges / EDGE
      }
    },
    remove,
    hide(id, hidden) {
      const entry = entries.get(id)
      if (!entry || kept.has(id) === hidden) return
      const { corners: c, edges: e } = entry
      if (hidden) {
        kept.set(id, { corners: corners.slice(c.start, c.start + c.room), edges: edges.slice(e.start, e.start + e.room) })
        corners.fill(entry.vertices.start, c.start, c.start + c.room)
        edges.fill(0, e.start, e.start + e.room)
      } else {
        const old = kept.get(id)!
        corners.set(old.corners, c.start)
        edges.set(old.edges, e.start)
        kept.delete(id)
      }
      touch(faces.index as BufferAttribute, c.start, c.room)
      if (withLines) touch(edgeBuffer(), e.start, e.room)
    },
    dispose() {
      faces.dispose()
      lines?.dispose()
    },
  }
}

/** One rectangle repeated for every edge: x runs along the edge, y across it. */
export function linesGeometry(edges: Float32Array): InstancedBufferGeometry {
  const geometry = new InstancedBufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([0, -0.5, 0, 1, -0.5, 0, 1, 0.5, 0, 0, 0.5, 0]), 3))
  geometry.setIndex([0, 1, 2, 0, 2, 3])
  const buffer = new InstancedInterleavedBuffer(edges as TypedArray, EDGE, 1)
  geometry.setAttribute('from', new InterleavedBufferAttribute(buffer, 3, 0))
  geometry.setAttribute('to', new InterleavedBufferAttribute(buffer, 3, 3))
  geometry.instanceCount = edges.length / EDGE
  return geometry
}

