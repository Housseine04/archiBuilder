import { describe, expect, test } from 'vitest'
import { sunDirection, sunPosition } from '../src/view/sun'

const at = (time: string, latitude: number, longitude: number) => sunPosition(new Date(time), latitude, longitude)

describe('the place of the sun', () => {
  // Published example of the NREL solar position algorithm (Reda and Andreas, 2008), in Colorado:
  // zenith 50.11162 degrees, so an altitude of 39.888, and azimuth 194.34024.
  test('agrees with the published example of the NREL algorithm', () => {
    const { altitude, azimuth } = at('2003-10-17T19:30:30Z', 39.742476, -105.1786)
    expect(Math.abs(altitude - 39.888)).toBeLessThan(0.05)
    expect(Math.abs(azimuth - 194.34)).toBeLessThan(0.05)
  })

  // Meeus, "Astronomical Algorithms", example 25.a: on 13 October 1992 at 0 h the declination is -7.785 degrees.
  // The sun is then exactly overhead somewhere on that parallel.
  test('agrees with the declination given by Meeus', () => {
    const highest = Math.max(...Array.from({ length: 3600 }, (_, i) => at('1992-10-13T00:00:00Z', -7.785, i / 10 - 180).altitude))
    expect(highest).toBeGreaterThan(89.9)
  })

  // On the longest day the sun stands 23.44 degrees above the equator: at noon in Paris, 90 - 48.85 + 23.44 = 64.59.
  // On the shortest one: 90 - 48.85 - 23.44 = 17.71, and 0.05 more because the air bends the light.
  test.each([['2024-06-20', 64.59], ['2024-12-21', 17.76]])('is as high as it must be at noon in Paris on %s', (day, expected) => {
    const minutes = Array.from({ length: 180 }, (_, i) => at(`${day}T00:00:00Z`.replace('00:00:00', new Date((10.5 * 60 + i) * 60_000).toISOString().slice(11, 19)), 48.85, 2.35))
    const noon = minutes.reduce((best, each) => (each.altitude > best.altitude ? each : best))
    expect(Math.abs(noon.altitude - expected)).toBeLessThan(0.05)
    expect(Math.abs(noon.azimuth - 180)).toBeLessThan(0.6)
  })

  // Almanacs give sunrise in London at 4:43 and sunset at 21:21 on 21 June 2024, summer time being one hour ahead.
  // The edge of the sun is then on the horizon, so its centre is 0.27 below, as seen through the air.
  test.each(['2024-06-21T03:43:00Z', '2024-06-21T20:21:00Z'])('is on the horizon at the sunrise and sunset of the almanac: %s', (time) => {
    expect(Math.abs(at(time, 51.507, -0.128).altitude + 0.27)).toBeLessThan(0.5)
  })

  // At the equinox the sun rises in the east and sets in the west.
  test('rises in the east and sets in the west at the equinox', () => {
    expect(Math.abs(at('2024-03-20T06:07:00Z', 0, 0).azimuth - 90)).toBeLessThan(0.5)
    expect(Math.abs(at('2024-03-20T18:07:00Z', 0, 0).azimuth - 270)).toBeLessThan(0.5)
  })
})

describe('the direction of the sun on the plan', () => {
  test('puts the south at the bottom of the sheet when north is at the top', () => {
    const [x, y, z] = sunDirection({ altitude: 30, azimuth: 180 }, 90)
    expect([x, y, z].map((value) => Math.round(value * 1000) / 1000 + 0)).toEqual([0, -0.866, 0.5])
  })

  // North points right on the sheet. East is then below, because it is a quarter turn clockwise from north.
  test('turns with the north of the project', () => {
    const [x, y] = sunDirection({ altitude: 0, azimuth: 90 }, 0)
    expect([x, y].map((value) => Math.round(value * 1000) / 1000 + 0)).toEqual([0, -1])
  })
})
