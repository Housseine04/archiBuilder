import { describe, expect, test } from 'vitest'
import { fromLambert, fromProject, toGlobe, toLocal, toProject } from '../src/around/frame'
import { lambert72 } from '../src/around/lambert'

/** Grand-Place 1 in Brussels, as the official register of addresses gives it in both systems. */
const GRAND_PLACE = { latitude: 50.84716793486232, longitude: 4.352007117717945 }
const ON_THE_GRID = [148820.07918, 170750.96901] as const
/** The register gives the place of today. Maps keep the one of 1989, since when Europe has drifted this far to the east and north, in metres. */
const DRIFT = [0.61, 0.65] as const

const near = (point: readonly number[], expected: readonly number[], digits = 2) => expected.forEach((value, i) => expect(point[i]).toBeCloseTo(value, digits))

describe('places and metres', () => {
  test('the Belgian grid agrees with the official register to 15 cm', () => {
    const [x, y] = lambert72(GRAND_PLACE)
    expect(Math.hypot(x - DRIFT[0] - ON_THE_GRID[0], y - DRIFT[1] - ON_THE_GRID[1])).toBeLessThan(0.15)
  })

  test('a minute of latitude is a nautical mile, and a minute of longitude is shorter in Brussels', () => {
    const local = toLocal(GRAND_PLACE)
    // At 50.85° one minute to the north is about 1854 m, one to the east about 1854 × cos 50.85° ≈ 1173 m.
    const [, north] = local({ ...GRAND_PLACE, latitude: GRAND_PLACE.latitude + 1 / 60 })
    const [east] = local({ ...GRAND_PLACE, longitude: GRAND_PLACE.longitude + 1 / 60 })
    expect(Math.abs(north - 1854)).toBeLessThan(1)
    expect(Math.abs(east - 1173)).toBeLessThan(2)
  })

  test('there and back is the same place', () => {
    const at = toGlobe(GRAND_PLACE)([120, -45])
    near(toLocal(GRAND_PLACE)(at), [120, -45], 6)
  })

  test('the map of Brussels and the map of the world put the same corner at the same place', () => {
    const corner = toGlobe(GRAND_PLACE)([200, 150])
    const [x, y] = fromLambert(GRAND_PLACE)(lambert72(corner))
    expect(Math.hypot(x - 200, y - 150)).toBeLessThan(0.01)
  })
})

describe('the building on its plot', () => {
  test('when north is up on the plan, east is to the right', () => {
    // The origin of the plan is 10 m east and 20 m north of the centre of the map.
    near(toProject([10, 20], 90)([13, 24]), [3, 4], 9)
  })

  test('when north is to the left of the plan, what lies to the north is on the left', () => {
    // North at 180° from +x: 5 m to the north becomes −5 in x. 5 m to the east becomes +5 in y.
    near(toProject([0, 0], 180)([0, 5]), [-5, 0], 9)
    near(toProject([0, 0], 180)([5, 0]), [0, 5], 9)
  })

  test('from the plan to the map and back', () => {
    near(fromProject([12, -7], 82)(toProject([12, -7], 82)([33, 21])), [33, 21], 9)
  })
})
