import type { Spot3 } from './frame'

const RAD = Math.PI / 180
const sin = (degrees: number) => Math.sin(degrees * RAD)
const cos = (degrees: number) => Math.cos(degrees * RAD)

interface SunPosition {
  /** Above the horizon, as seen through the air. */
  altitude: number
  /** From north, clockwise: 90 is east. */
  azimuth: number
}

/** In degrees, for the instant of `date`. After Meeus, "Astronomical Algorithms", chapters 25 and 16: about 0.01 degree. */
export function sunPosition(date: Date, latitude: number, longitude: number): SunPosition {
  const days = date.getTime() / 86_400_000 - 10_957.5
  const t = days / 36_525
  const mean = 280.46646 + 36_000.76983 * t
  const anomaly = 357.52911 + 35_999.05029 * t
  const centre =
    (1.914602 - 0.004817 * t) * sin(anomaly) + (0.019993 - 0.000101 * t) * sin(2 * anomaly) + 0.000289 * sin(3 * anomaly)
  const node = 125.04 - 1934.136 * t
  const ecliptic = mean + centre - 0.00569 - 0.00478 * sin(node)
  const tilt = 23.439291 - 0.0130042 * t + 0.00256 * cos(node)

  const declination = Math.asin(sin(tilt) * sin(ecliptic)) / RAD
  const ascension = Math.atan2(cos(tilt) * sin(ecliptic), cos(ecliptic)) / RAD
  const hour = 280.46061837 + 360.98564736629 * days + longitude - ascension

  const height = Math.asin(sin(latitude) * sin(declination) + cos(latitude) * cos(declination) * cos(hour)) / RAD
  const azimuth = Math.atan2(sin(hour), cos(hour) * sin(latitude) - (sin(declination) / cos(declination)) * cos(latitude)) / RAD + 180
  const bending = height > -1 ? 1.02 / 60 / Math.tan((height + 10.3 / (height + 5.11)) * RAD) : 0
  return { altitude: height + bending, azimuth: ((azimuth % 360) + 360) % 360 }
}

/** Towards the sun, in project axes. `north` is in degrees from +x, anticlockwise. */
export function sunDirection({ altitude, azimuth }: SunPosition, north: number): Spot3 {
  const angle = north - azimuth
  return [cos(altitude) * cos(angle), cos(altitude) * sin(angle), sin(altitude)]
}
