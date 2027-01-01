import type { Point } from '../../core/types'
import { signedArea, type Polygon } from '../../plan/polygon'
import type { Neighbour } from '../types'
import { MapTrouble } from './net'

const VOLUME = 31
/** A face this level, at the bottom of its building, is its ground floor seen from below. */
const LEVEL = 0.95
const BOTTOM = 0.3

/**
 * The buildings of a square kilometre of Brussels: a shapefile whose records are closed volumes, and the table with their names.
 * `place` turns the grid of the file into the axes of the extract, `isNear` tells which outlines are wanted.
 */
export function solidsIn(shapes: Uint8Array<ArrayBuffer>, table: Uint8Array<ArrayBuffer>, place: (at: Point) => Point, isNear: (at: Point) => boolean): Neighbour[] {
  const view = new DataView(shapes.buffer, shapes.byteOffset, shapes.length)
  const names = namesIn(table)
  if (shapes.length < 100 || view.getInt32(32, true) !== VOLUME) throw new MapTrouble("Le fichier des bâtiments de Bruxelles n'a pas la forme attendue.")
  const found: Neighbour[] = []
  for (let at = 100, record = 0; at + 8 <= shapes.length; record++) {
    const size = view.getInt32(at + 4) * 2
    const start = at + 8
    at = start + size
    if (view.getInt32(start, true) !== VOLUME) continue
    const middle: Point = [(view.getFloat64(start + 4, true) + view.getFloat64(start + 20, true)) / 2, (view.getFloat64(start + 12, true) + view.getFloat64(start + 28, true)) / 2]
    const wide = Math.hypot(view.getFloat64(start + 20, true) - view.getFloat64(start + 4, true), view.getFloat64(start + 28, true) - view.getFloat64(start + 12, true)) / 2
    const [x, y] = place(middle)
    // The nearest place that the box around it can reach.
    const far = Math.hypot(x, y)
    const nearest: Point = far <= wide ? [0, 0] : [(x * (far - wide)) / far, (y * (far - wide)) / far]
    if (!isNear(nearest)) continue
    const one = solidAt(view, start, `u-${names(record)}`, place)
    if (one?.footprint.some(({ outer }) => outer.some(isNear))) found.push(one)
  }
  return found
}

/** The number at the end of an address such as https://databrussels.be/id/buildingsolid/574241, for each line of the table. */
function namesIn(table: Uint8Array<ArrayBuffer>): (record: number) => string {
  const view = new DataView(table.buffer, table.byteOffset, table.length)
  const [start, size] = [view.getUint16(8, true), view.getUint16(10, true)]
  const width = table[32 + 16]!
  return (record) => {
    const text = new TextDecoder().decode(table.subarray(start + record * size + 1, start + record * size + 1 + width)).trim()
    return text.slice(text.lastIndexOf('/') + 1) || `line-${record}`
  }
}

function solidAt(view: DataView, start: number, id: string, place: (at: Point) => Point): Neighbour | null {
  const [parts, count] = [view.getInt32(start + 36, true), view.getInt32(start + 40, true)]
  const firsts = start + 44
  const plan = firsts + parts * 8
  const heights = plan + count * 16 + 16
  const places: number[] = []
  const known = new Map<string, number>()
  const number = (i: number) => {
    const z = view.getFloat64(heights + i * 8, true)
    const [x, y] = [view.getFloat64(plan + i * 16, true), view.getFloat64(plan + i * 16 + 8, true)]
    const key = `${Math.round(x * 100)} ${Math.round(y * 100)} ${Math.round(z * 100)}`
    const before = known.get(key)
    if (before !== undefined) return before
    places.push(...place([x, y]), z)
    known.set(key, places.length / 3 - 1)
    return places.length / 3 - 1
  }
  const faces: number[][] = []
  for (let p = 0; p < parts; p++) {
    const from = view.getInt32(firsts + p * 4, true)
    const to = p + 1 < parts ? view.getInt32(firsts + p * 4 + 4, true) : count
    const face: number[] = []
    for (let i = from; i < to; i++) {
      const corner = number(i)
      if (face.at(-1) !== corner) face.push(corner)
    }
    if (face[0] === face.at(-1)) face.pop()
    if (face.length >= 3) faces.push(face)
  }
  if (faces.length === 0) return null
  const points = new Float64Array(places)
  let [low, high] = [Infinity, -Infinity]
  for (let i = 2; i < points.length; i += 3) {
    low = Math.min(low, points[i]!)
    high = Math.max(high, points[i]!)
  }
  // This format turns its faces the other way than ours. The sign of the volume tells, whatever the file does.
  if (faces.reduce((sum, face) => sum + facing(points, face, low), 0) < 0) for (const face of faces) face.reverse()
  const isGround = (face: number[]) => face.every((corner) => points[corner * 3 + 2]! < low + BOTTOM) && isLevel(points, face)
  const footprint = faces.filter(isGround).map((face): Polygon => {
    const outer = face.map((corner): Point => [points[corner * 3]!, points[corner * 3 + 1]!])
    return { outer: signedArea(outer) < 0 ? outer.reverse() : outer, holes: [] }
  })
  return { id, footprint, volume: { points, faces: faces.filter((face) => !isGround(face)) }, height: high - low, storeys: null, under: null }
}

/** Six times the volume between a face and the first point of the building. Positive when the face looks outwards. */
function facing(points: Float64Array, face: readonly number[], low: number): number {
  const [x, y, z] = normalOf(points, face)
  const at = face[0]! * 3
  return (points[at]! - points[0]!) * x + (points[at + 1]! - points[1]!) * y + (points[at + 2]! - low) * z
}

/** The normal of a flat face, as long as twice its area. */
export function normalOf(points: ArrayLike<number>, face: readonly number[]): [number, number, number] {
  let [x, y, z] = [0, 0, 0]
  let a = face[face.length - 1]!
  for (const b of face) {
    const [ax, ay, az, bx, by, bz] = [points[a * 3]!, points[a * 3 + 1]!, points[a * 3 + 2]!, points[b * 3]!, points[b * 3 + 1]!, points[b * 3 + 2]!]
    x += (ay - by) * (az + bz)
    y += (az - bz) * (ax + bx)
    z += (ax - bx) * (ay + by)
    a = b
  }
  return [x, y, z]
}

function isLevel(points: Float64Array, face: number[]): boolean {
  const [x, y, z] = normalOf(points, face)
  return Math.abs(z) > LEVEL * Math.hypot(x, y, z)
}
