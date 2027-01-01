import { describe, expect, test } from 'vitest'
import { areaText, withoutOverlap } from '../src/view/labels'
import { along, axesOf, between, dot, eyeOf, fit, fitFromGround, fromCamera, groundDepth, RAD, reshaped, shows, STEEPEST, toCamera, type Spot3 } from '../src/view/frame'

/** The corners of a building of 14 m by 11 m, 9.75 m high. */
const CORNERS: Spot3[] = [0, 14].flatMap((x) => [0, 11].flatMap((y) => [0, 9.75].map((z): Spot3 => [x, y, z])))
/** A tablet lying down, a tablet standing, a phone, a wide screen. */
const SCREENS = [1366 / 1024, 1024 / 1366, 390 / 844, 21 / 9]

const round = (spot: readonly number[]) => spot.map((value) => Math.round(value * 1000) / 1000 + 0)

describe('ready views', () => {
  test.each(SCREENS)('show the whole building on a screen %f times as wide as high', (aspect) => {
    for (const yaw of [0, 53, 90, 122, 270]) {
      for (const pitch of [0, -0.47, -STEEPEST]) {
        expect(shows(fit(CORNERS, yaw * RAD, pitch, 30, aspect), CORNERS, aspect)).toBe(true)
      }
    }
  })

  // A 14 m wide façade fills 86 % of the width. With a field of 14 degrees on a square screen, half the picture
  // is tan(7°) = 0.12278 wide at 1 m, so the eye is 7 / (0.12278 * 0.86) = 66.29 m before the façade.
  test('come as near as the façade allows', () => {
    const view = fit(CORNERS, 90 * RAD, 0, 14, 1)
    expect(eyeOf(view)[1]).toBeCloseTo(-66.29, 1)
    expect(eyeOf(view)[0]).toBeCloseTo(7, 5)
  })

  test('from the street are taken at the height of the eyes', () => {
    for (const aspect of SCREENS) {
      const view = fitFromGround(CORNERS, 108 * RAD, () => 1.62, 38, aspect)
      expect(eyeOf(view)[2]).toBeCloseTo(1.62, 6)
      expect(shows(view, CORNERS, aspect)).toBe(true)
    }
  })

  test('from the street begin with the ground at the lower edge of the picture', () => {
    // Eyes at 1.62 m, 0.03 m more above the ground that is drawn, and a level sight of 38 degrees: 1.65 / tan(19°) = 4.79 m.
    const level = { target: [0, 0, 1.62] as Spot3, yaw: 0, pitch: 0, distance: 30, field: 38 }
    expect(groundDepth(level)).toBeCloseTo(4.79, 2)
    // Looking up by more than half of the field, one sees no ground.
    expect(groundDepth({ ...level, pitch: 20 * RAD, target: [30, 0, 20] })).toBe(Infinity)
  })

  test('from above keep the top of the sheet at the top of the screen', () => {
    const { up, right } = axesOf(fit(CORNERS, Math.PI / 2, -STEEPEST, 30, 1))
    expect(round(up).slice(0, 2)).toEqual([0, 1])
    expect(round(right)).toEqual([1, 0, 0])
  })
})

describe('a building turned by hand', () => {
  // A tablet lying down, without and with a panel of 380 px beside the picture; and a page enlarged to 200 %.
  test.each([[1290 / 972, 910 / 972], [607 / 460, 227 / 460], [390 / 695, 390 / 239]])('stays whole when a panel opens (%f, then %f), and comes back when it closes', (wide, narrow) => {
    // Turned by 8 degrees and pulled a little aside, still whole.
    const turned = fit(CORNERS, 130 * RAD, -27 * RAD, 30, wide)
    const view = { ...turned, target: along(turned.target, axesOf(turned).right, 0.4) }
    expect(shows(view, CORNERS, wide, 1)).toBe(true)
    const beside = reshaped(view, CORNERS, wide, narrow)
    expect(shows(beside, CORNERS, narrow, 1)).toBe(true)
    expect([beside.yaw, beside.pitch, beside.field]).toEqual([view.yaw, view.pitch, view.field])
    // From the same place as before, as far as the same building is seen.
    const back = reshaped(view, CORNERS, wide, wide)
    expect(round(eyeOf(back))).toEqual(round(eyeOf(view)))
  })

  test('keeps the detail that one looks at in the middle', () => {
    const near = { target: [5, 0, 4] as Spot3, yaw: 90 * RAD, pitch: 0, distance: 6, field: 30 }
    const beside = reshaped(near, CORNERS, 1290 / 972, 910 / 972)
    expect(beside.target).toEqual(near.target)
    expect(beside.distance).toBeGreaterThan(6)
    expect(beside.distance).toBeLessThan(6 * 1290 / 910 + 1e-9)
  })
})

describe('saved cameras', () => {
  test.each([[0.4, -0.3], [Math.PI / 2, -STEEPEST], [-2, 0.2]])('give the same view back (%f, %f)', (yaw, pitch) => {
    const view = { target: [3, 4, 5] as Spot3, yaw, pitch, distance: 12, field: 30 }
    const back = fromCamera(toCamera(view))
    expect(back.yaw).toBeCloseTo(yaw, 4)
    expect(back.pitch).toBeCloseTo(pitch, 6)
    expect(back.distance).toBeCloseTo(12, 6)
  })

  test('are reached by the shorter way around', () => {
    const view = { target: [0, 0, 0] as Spot3, yaw: 170 * RAD, pitch: 0, distance: 10, field: 30 }
    // From 170 to -170 degrees there are 20 degrees, through 180.
    expect(Math.abs(between(view, { ...view, yaw: -170 * RAD }, 0.5).yaw / RAD)).toBeCloseTo(180, 6)
  })
})

test('the axes of a view are square to each other', () => {
  const { forward, right, up } = axesOf({ yaw: 1.1, pitch: -0.6 })
  for (const [a, b] of [[forward, right], [right, up], [up, forward]] as const) expect(dot(a, b)).toBeCloseTo(0, 12)
  expect(round(along([0, 0, 0], forward, 1))).toEqual(round(forward))
})

describe('the names of the rooms', () => {
  test('give the area in French', () => {
    expect(areaText(25.6)).toBe('25,60 m²')
    expect(areaText(null)).toBe('surface à compléter')
  })

  test('never cover each other, and the first ones win', () => {
    const box = (x: number, y: number) => ({ x, y, width: 80, height: 40 })
    // The second starts 60 px to the right of the first, which is 80 px wide. The third is 90 px away: 80 + 5 of free space fit.
    expect(withoutOverlap([box(100, 100), box(160, 100), box(190, 100), null, box(100, 150)])).toEqual([true, false, true, false, true])
  })
})
