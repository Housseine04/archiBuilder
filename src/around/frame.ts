import type { Point } from '../core/types'
import { lambert72 } from './lambert'

/** A place on the globe, in degrees (WGS 84). */
export interface Globe {
  latitude: number
  longitude: number
}

const RAD = Math.PI / 180
/** The ellipsoid of WGS 84. */
const A = 6378137
const E2 = 0.00669437999014

/** Metres for one radian to the north and to the east. */
function radii(latitude: number): { north: number; east: number } {
  const s = 1 - E2 * Math.sin(latitude * RAD) ** 2
  return { north: (A * (1 - E2)) / s ** 1.5, east: (A / Math.sqrt(s)) * Math.cos(latitude * RAD) }
}

/** Metres to the east and north of a centre. Right to a centimetre within a few kilometres. */
export function toLocal(centre: Globe): (at: Globe) => Point {
  const { north, east } = radii(centre.latitude)
  return ({ latitude, longitude }) => [(longitude - centre.longitude) * RAD * east, (latitude - centre.latitude) * RAD * north]
}

export function toGlobe(centre: Globe): (at: Point) => Globe {
  const { north, east } = radii(centre.latitude)
  return ([x, y]) => ({ latitude: centre.latitude + y / (RAD * north), longitude: centre.longitude + x / (RAD * east) })
}

/** From the Belgian grid to metres around a centre. North of the grid is not exactly north, and its metres are not exactly metres. */
export function fromLambert(centre: Globe): (at: Point) => Point {
  const globe = toGlobe(centre)
  const [x0, y0] = lambert72(centre)
  // As wide as an extract, over which both are straight.
  const far = 300
  const [ex, ey] = lambert72(globe([far, 0]))
  const [nx, ny] = lambert72(globe([0, far]))
  const [a, b, c, d] = [(ex - x0) / far, (nx - x0) / far, (ey - y0) / far, (ny - y0) / far]
  const size = a * d - b * c
  return ([x, y]) => [(d * (x - x0) - b * (y - y0)) / size, (a * (y - y0) - c * (x - x0)) / size]
}

/** From the axes of an extract to those of the project. `at` is the origin of the project in the extract, `north` its direction of north from +x. */
export function toProject(at: Point, north: number): (from: Point) => Point {
  const turn = (north - 90) * RAD
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
  return ([x, y]) => [(x - at[0]) * cos - (y - at[1]) * sin, (x - at[0]) * sin + (y - at[1]) * cos]
}

export function fromProject(at: Point, north: number): (from: Point) => Point {
  const turn = (90 - north) * RAD
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
  return ([x, y]) => [x * cos - y * sin + at[0], x * sin + y * cos + at[1]]
}
