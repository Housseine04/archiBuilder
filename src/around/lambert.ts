import type { Point } from '../core/types'
import type { Globe } from './frame'

const RAD = Math.PI / 180
const WGS84 = { a: 6378137, f: 1 / 298.257223563 }
const HAYFORD = { a: 6378388, f: 1 / 297 }
/** From the Belgian datum of 1972 to WGS 84, as EPSG:31370 gives it: metres, seconds of arc, millionths. */
const SHIFT = { x: -106.8686, y: 52.2978, z: -103.7239, rx: 0.3366, ry: -0.457, rz: 1.8422, scale: -1.2747 }
/** Belgian Lambert 72. */
const GRID = { first: 49.8333339, second: 51.16666723333333, middle: 4.367486666666666, x: 150000.013, y: 5400088.438 }

const square = (f: number) => f * (2 - f)

function toSpace({ latitude, longitude }: Globe, { a, f }: typeof WGS84): [number, number, number] {
  const [lat, lon] = [latitude * RAD, longitude * RAD]
  const n = a / Math.sqrt(1 - square(f) * Math.sin(lat) ** 2)
  return [n * Math.cos(lat) * Math.cos(lon), n * Math.cos(lat) * Math.sin(lon), n * (1 - square(f)) * Math.sin(lat)]
}

function toBelgianDatum([x, y, z]: [number, number, number]): [number, number, number] {
  const second = RAD / 3600
  const [rx, ry, rz] = [SHIFT.rx * second, SHIFT.ry * second, SHIFT.rz * second]
  const by = 1 + SHIFT.scale * 1e-6
  const [u, v, w] = [(x - SHIFT.x) / by, (y - SHIFT.y) / by, (z - SHIFT.z) / by]
  return [u + rz * v - ry * w, -rz * u + v + rx * w, ry * u - rx * v + w]
}

/** The national grid in which Brussels publishes its maps, in metres to the east and north. */
export function lambert72(at: Globe): Point {
  const [x, y, z] = toBelgianDatum(toSpace(at, WGS84))
  const e2 = square(HAYFORD.f)
  const e = Math.sqrt(e2)
  const flat = Math.hypot(x, y)
  let lat = Math.atan2(z, flat * (1 - e2))
  for (let i = 0; i < 6; i++) {
    const n = HAYFORD.a / Math.sqrt(1 - e2 * Math.sin(lat) ** 2)
    lat = Math.atan2(z + e2 * n * Math.sin(lat), flat)
  }
  const m = (angle: number) => Math.cos(angle) / Math.sqrt(1 - e2 * Math.sin(angle) ** 2)
  const t = (angle: number) => Math.tan(Math.PI / 4 - angle / 2) / ((1 - e * Math.sin(angle)) / (1 + e * Math.sin(angle))) ** (e / 2)
  const [one, two] = [GRID.first * RAD, GRID.second * RAD]
  const n = Math.log(m(one) / m(two)) / Math.log(t(one) / t(two))
  const reach = (angle: number) => ((HAYFORD.a * m(one)) / (n * t(one) ** n)) * t(angle) ** n
  const turn = n * (Math.atan2(y, x) - GRID.middle * RAD)
  return [GRID.x + reach(lat) * Math.sin(turn), GRID.y - reach(lat) * Math.cos(turn)]
}
