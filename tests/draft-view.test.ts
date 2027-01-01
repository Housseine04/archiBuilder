import { describe, expect, test } from 'vitest'
import { around, barOf, carried, kept, recentred, revealed, toPlan, toScreen, whole, type View } from '../src/app/draft/view'

/** The origin of the plan is 100 px from the left and 500 px from the top, and one metre takes 50 px. */
const VIEW: View = { x: 100, y: 500, scale: 50 }

const near = (point: readonly number[], expected: readonly number[]) => expected.forEach((value, i) => expect(point[i]).toBeCloseTo(value, 6))

describe('the plan on the screen', () => {
  test('north is up: 4 m to the east and 3 m to the north', () => {
    // 100 + 4 × 50 = 300 and 500 − 3 × 50 = 350
    near(toScreen(VIEW, [4, 3]), [300, 350])
    near(toPlan(VIEW, [300, 350]), [4, 3])
  })

  test('zooming in keeps what is under the cursor', () => {
    const at = [300, 350] as const
    const next = around(VIEW, at, 2)
    expect(next.scale).toBe(100)
    near(toPlan(next, at), [4, 3])
    // One metre further to the right is now 100 px away.
    near(toScreen(next, [5, 3]), [400, 350])
  })

  test('two fingers carry what is between them', () => {
    // They begin around (4, 3), move 60 px to the right and 10 px down, and open one and a half times as wide.
    const next = carried(VIEW, [300, 350], [360, 360], 1.5)
    near(toPlan(next, [360, 360]), [4, 3])
    expect(next.scale).toBe(75)
  })

  test('the zoom stops at both ends, and the place under the fingers still holds', () => {
    const close = around(VIEW, [300, 350], 1e6)
    expect(close.scale).toBe(4000)
    near(toPlan(close, [300, 350]), [4, 3])
    expect(around(VIEW, [300, 350], 1e-6).scale).toBe(2)
  })

  test('everything is seen, in the middle and as large as it can be', () => {
    // 10 m by 5 m in 1160 × 812 px with 56 px free on each side, and 104 px on the right for the storeys:
    // (1160 − 160) / 10 = 100 px per metre is less than (812 − 112) / 5 = 140.
    const view = whole({ minX: 0, minY: 0, maxX: 10, maxY: 5 }, { width: 1160, height: 812 })
    expect(view.scale).toBeCloseTo(100, 6)
    near(toScreen(view, [0, 0]), [56, 656])
    near(toScreen(view, [10, 5]), [1056, 156])
    // Upright, the building stays between the buttons, which are above and below it: (800 − 112) / 10.
    expect(whole({ minX: 0, minY: 0, maxX: 10, maxY: 5 }, { width: 800, height: 1000 }).scale).toBeCloseTo(68.8, 6)
  })

  test('what is chosen elsewhere comes into sight, no closer than before', () => {
    const size = { width: 1000, height: 800 }
    expect(revealed(VIEW, { minX: 2, minY: 2, maxX: 4, maxY: 4 }, size)).toBe(VIEW)
    // 30 m away: its middle, (31, 3), comes to the middle of the screen.
    const far = revealed(VIEW, { minX: 30, minY: 2, maxX: 32, maxY: 4 }, size)
    expect(far.scale).toBe(50)
    near(toScreen(far, [31, 3]), [500, 400])
    // 40 m wide, with 56 px free on the left and 104 on the right: (1000 − 160) / 40 = 21 px per metre.
    expect(revealed(VIEW, { minX: 0, minY: 0, maxX: 40, maxY: 10 }, size).scale).toBeCloseTo(21, 6)
  })

  test('a screen that turns keeps what was in its middle', () => {
    const [before, after] = [{ width: 1290, height: 868 }, { width: 948, height: 1210 }]
    const middle = toPlan(VIEW, [1290 / 2, 868 / 2])
    near(toPlan(recentred(VIEW, before, after), [948 / 2, 1210 / 2]), middle)
  })

  test('the plan cannot be lost outside of the screen', () => {
    // A building of 10 m by 10 m is 500 px wide. Pushed 3000 px to the left, 56 px of it stay in sight.
    const view = kept({ ...VIEW, x: -3000 }, { minX: 0, minY: 0, maxX: 10, maxY: 10 }, { width: 1000, height: 800 })
    near(toScreen(view, [10, 0]), [56, 500])
  })

  test.each([
    // The longest round length within 132 px: 2 m at 50 px per metre is 100 px, and 5 m would be 250 px.
    [50, 2], [130, 1], [140, 0.5], [2, 50], [4000, 0.05],
  ])('at %d px per metre the scale bar is %d m long', (scale, length) => {
    expect(barOf(scale, 132)).toBe(length)
  })
})
