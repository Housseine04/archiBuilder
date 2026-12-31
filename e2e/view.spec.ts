import { expect, test, type CDPSession, type Page } from '@playwright/test'
import { camera, colours, fingers, onScreen, open, pencil, SMALL, still } from './fixtures/hands'
import type { Spot3 } from '../src/view/frame'
import type { SavedCamera } from '../src/view/types'

/** The house of boxes in fixtures/house.ts: 10 m by 5 m, 3 m high, with railings up to 4.1 m. */
const CORNERS: Spot3[] = [0, 10].flatMap((x) => [0, 5].flatMap((y) => [0, 4.1].map((z): Spot3 => [x, y, z])))

// Without a graphics card a picture of this size takes about a second.
test.describe.configure({ timeout: 120_000 })

const gap = (a: readonly number[], b: readonly number[]) => Math.hypot(...a.map((value, i) => value - b[i]!))
const away = ({ position, target }: SavedCamera) => gap(position, target)
const goTo = async (page: Page, view: 'corner' | 'top' | 'street' | { elevation: number }) => {
  await page.evaluate((view) => window.viewer.goTo(view, { instant: true }), view)
  await still(page)
}
const selected = (page: Page) => page.evaluate(() => window.viewer.display.selected)

test.describe('on every screen', () => {
  test('the whole house is on the screen in every ready view', async ({ page }) => {
    await open(page)
    const { width, height } = page.viewportSize()!
    for (const view of ['corner', 'top', 'street', { elevation: 90 }, { elevation: 180 }] as const) {
      await goTo(page, view)
      const now = await camera(page)
      for (const corner of CORNERS) {
        const [x, y] = onScreen(page, now, corner)
        expect(x).toBeGreaterThan(0)
        expect(x).toBeLessThan(width)
        expect(y).toBeGreaterThan(0)
        expect(y).toBeLessThan(height)
      }
    }
  })

  test('nothing is drawn while nothing moves', async ({ page }) => {
    await open(page)
    const before = await page.evaluate(() => window.drawn)
    await page.waitForTimeout(1500)
    expect(await page.evaluate(() => window.drawn)).toBe(before)
  })

  test('nothing is drawn behind a page that covers the picture, and it is up to date afterwards', async ({ page }) => {
    await open(page)
    const before = await page.evaluate(() => {
      window.viewer.cover(true)
      window.viewer.goTo('top', { instant: true })
      return window.drawn
    })
    await page.waitForTimeout(1500)
    expect(await page.evaluate(() => window.drawn)).toBe(before)
    await page.evaluate(() => window.viewer.cover(false))
    await expect.poll(() => page.evaluate(() => window.drawn)).toBeGreaterThan(before)
  })
})

test.describe('with fingers and the pencil', () => {
  test.skip(({ hasTouch, isMobile }) => !hasTouch || isMobile, 'on the iPad')
  let session: CDPSession
  test.beforeEach(async ({ page }) => {
    await open(page)
    session = await page.context().newCDPSession(page)
  })

  test('one finger turns around the house', async ({ page }) => {
    const before = await camera(page)
    await fingers(session).drag([[600, 500]], [[800, 460]])
    await still(page)
    const after = await camera(page)
    expect(gap(before.position, after.position)).toBeGreaterThan(3)
    // The house stays where it was: only the side seen has changed.
    expect(onScreen(page, after, [5, 2.5, 1.5])[0]).toBeGreaterThan(500)
    expect(onScreen(page, after, [5, 2.5, 1.5])[0]).toBeLessThan(866)
  })

  test('two fingers slide and pinch at the same time, and hold what they touch', async ({ page }) => {
    // Seen from above, the fingers are on both sides of the corner of the terrace at (10, 5).
    await goTo(page, 'top')
    const before = await camera(page)
    const [x, y] = onScreen(page, before, [9.5, 4.9, 3])
    // From 100 px apart to 200 px apart, while the middle goes 150 px to the left and 100 px down.
    await fingers(session).drag([[x - 50, y], [x + 50, y]], [[x - 250, y + 100], [x - 50, y + 100]])
    await still(page)
    const after = await camera(page)
    expect(gap(onScreen(page, after, [9.5, 4.9, 3]), [x - 150, y + 100])).toBeLessThan(6)
    const wide = (now: SavedCamera) => gap(onScreen(page, now, [9, 4.5, 3]), onScreen(page, now, [10, 4.5, 3]))
    expect(wide(after) / wide(before)).toBeCloseTo(2, 1)
    expect(await page.evaluate(() => window.visualViewport!.scale)).toBe(1)
  })

  test('a tap selects, and a drag never does', async ({ page }) => {
    await goTo(page, { elevation: 90 })
    const wall = onScreen(page, await camera(page), [7, 0, 1.4])
    await fingers(session).drag([wall], [[wall[0] + 60, wall[1]]])
    expect(await selected(page)).toBeNull()
    await goTo(page, { elevation: 90 })
    await fingers(session).tap(wall)
    await expect.poll(() => selected(page)).toBe('south')
    await page.waitForTimeout(400)
    await fingers(session).tap([20, 20])
    await expect.poll(() => selected(page)).toBeNull()
  })

  test('a double tap brings the point touched to the middle', async ({ page }) => {
    await goTo(page, 'top')
    const at = onScreen(page, await camera(page), [8, 1, 3])
    await fingers(session).tap(at, 2)
    await still(page)
    expect(gap(onScreen(page, await camera(page), [8, 1, 3]), [683, 512])).toBeLessThan(3)
  })

  test('the pencil points and never moves the camera, and the palm beside it is ignored', async ({ page }) => {
    await goTo(page, { elevation: 90 })
    const before = await camera(page)
    const pen = pencil(session)
    await pen.down([500, 500])
    await fingers(session).drag([[900, 800], [1000, 820]], [[950, 700], [1100, 700]])
    for (const x of [540, 600, 700]) await pen.move([x, 520])
    await pen.up([700, 520])
    await still(page)
    expect(await camera(page)).toEqual(before)
    expect(await selected(page)).toBeNull()
    const wall = onScreen(page, before, [7, 0, 1.4])
    await pen.down(wall)
    await pen.up(wall)
    await expect.poll(() => selected(page)).toBe('south')
    expect(await camera(page)).toEqual(before)
  })

  test('the camera never goes under the ground', async ({ page }) => {
    for (let i = 0; i < 3; i++) await fingers(session).drag([[600, 900]], [[600, 100]])
    await still(page)
    expect((await camera(page)).position[2]).toBeGreaterThan(0.4)
  })

  test('a touch stops a movement', async ({ page }) => {
    await page.setViewportSize(SMALL)
    await still(page)
    await page.evaluate(() => window.viewer.goTo('top'))
    await page.waitForTimeout(150)
    await fingers(session).tap([20, 20])
    await still(page)
    // The view from above looks straight down. The movement stopped before.
    const { position, target } = await camera(page)
    expect(Math.hypot(position[0] - target[0], position[1] - target[1])).toBeGreaterThan(0.3)
  })
})

test.describe('with a mouse', () => {
  test.skip(({ hasTouch }) => hasTouch, 'on the laptop')

  test('the wheel comes nearer to what is under the cursor, and stops before the wall', async ({ page }) => {
    await page.setViewportSize(SMALL)
    await open(page)
    await goTo(page, { elevation: 90 })
    const before = await camera(page)
    const at = onScreen(page, before, [7, 0, 1.4])
    await page.mouse.move(...(at as [number, number]))
    await page.mouse.wheel(0, -200)
    await still(page)
    const nearer = await camera(page)
    expect(away(nearer)).toBeLessThan(away(before) * 0.8)
    expect(gap(onScreen(page, nearer, [7, 0, 1.4]), at)).toBeLessThan(3)
    for (let i = 0; i < 30; i++) await page.mouse.wheel(0, -240)
    await still(page)
    // The face of the wall is at y = 0.
    expect((await camera(page)).position[1]).toBeLessThan(-0.05)
    for (let i = 0; i < 40; i++) await page.mouse.wheel(0, 240)
    await still(page)
    // However far one goes, the house stays large enough to be found.
    const far = await camera(page)
    expect(onScreen(page, far, [10, 0, 0])[0] - onScreen(page, far, [0, 0, 0])[0]).toBeGreaterThan(SMALL.height / 10)
  })

  test('the right button slides the picture', async ({ page }) => {
    await open(page)
    await goTo(page, 'top')
    const at = onScreen(page, await camera(page), [5, 2, 3])
    await page.mouse.move(...(at as [number, number]))
    await page.mouse.down({ button: 'right' })
    await page.mouse.move(at[0] + 90, at[1] - 40, { steps: 5 })
    await page.waitForTimeout(150)
    await page.mouse.up({ button: 'right' })
    await still(page)
    expect(gap(onScreen(page, await camera(page), [5, 2, 3]), [at[0] + 90, at[1] - 40])).toBeLessThan(3)
  })
})

test.describe('with the keyboard', () => {
  test.skip(({ hasTouch }) => hasTouch, 'on the laptop')

  test('the arrows turn around the house, plus comes nearer, and one sees where the keyboard is', async ({ page }) => {
    await page.setViewportSize(SMALL)
    await open(page)
    await page.keyboard.press('Tab')
    expect(await page.locator('canvas').evaluate((canvas) => getComputedStyle(canvas).outlineStyle)).not.toBe('none')
    const before = await camera(page)
    for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight')
    await still(page)
    const turned = await camera(page)
    // Five times 0.035 of half a turn: 5 x 6.3 = 31.5 degrees.
    const around = ({ position: [x, y], target }: SavedCamera) => (Math.atan2(y - target[1], x - target[0]) * 180) / Math.PI
    expect(around(turned) - around(before)).toBeCloseTo(31.5, 0)
    expect(away(turned)).toBeCloseTo(away(before), 1)
    await page.keyboard.press('+')
    await still(page)
    expect(away(await camera(page)) / away(turned)).toBeCloseTo(1 / 1.2, 1)
  })
})

test.describe('what is displayed', () => {
  test.skip(({ isMobile, hasTouch }) => isMobile || hasTouch, 'once is enough')
  test.use({ viewport: SMALL })

  test('a cut is filled with a dark tone', async ({ page }) => {
    await open(page)
    await page.evaluate(() => window.viewer.setDisplay({ cut: { kind: 'horizontal', height: 1.2 } }))
    await goTo(page, 'top')
    const now = await camera(page)
    // In the north wall, in the partition, and on the floor of the living room.
    const [wall, partition, floor] = await colours(page, [[5, 4.9, 1.2], [4.05, 1, 1.2], [1, 1.5, 0]].map((at) => onScreen(page, now, at as unknown as Spot3)))
    for (const tone of [wall!, partition!]) for (const part of tone) expect(part).toBeLessThan(70)
    expect(Math.max(...floor!)).toBeGreaterThan(110)
  })

  test('a section through storeys that come back together is filled as well', async ({ page }) => {
    await open(page)
    await page.evaluate(() => window.viewer.setDisplay({ apart: 3 }))
    await still(page)
    // The middle of the house is at x = 5. The section at x = 7 shows what is on its left, seen from the right.
    await page.evaluate(() => window.viewer.setDisplay({ apart: 0, cut: { kind: 'vertical', angle: 0, offset: 2 } }))
    await goTo(page, { elevation: 180 })
    const now = await camera(page)
    // In the slab between the storeys, near each end of the section, and in the step under it: x 6.75 to 7 is 8 x 0.1875 = 1.50 m high.
    const inside = await colours(page, [[7, 0.5, 2.9], [7, 3.5, 2.9], [7, 4.3, 0.7]].map((at) => onScreen(page, now, at as unknown as Spot3)))
    for (const part of inside.flat()) expect(part).toBeLessThan(70)
  })

  test('a storey alone hides what is above and its names', async ({ page }) => {
    await open(page)
    await page.evaluate(() => window.viewer.setDisplay({ storey: 'ground' }))
    await goTo(page, 'top')
    const plain = await page.screenshot()
    // The terrace is the only room named here, on the storey that is hidden.
    await page.evaluate(async () => {
      const { houseScene } = await import('/e2e/fixtures/house.ts' as string) as typeof import('./fixtures/house')
      window.viewer.setScene({ ...houseScene, rooms: houseScene.rooms.filter(({ id }) => id === 'terrace') })
      window.viewer.setDisplay({ labels: true })
    })
    await still(page)
    expect((await page.screenshot()).equals(plain)).toBe(true)
    await page.evaluate(() => window.viewer.setDisplay({ storey: null }))
    await still(page)
    const named = await page.screenshot()
    await page.evaluate(() => window.viewer.setDisplay({ labels: false }))
    await still(page)
    expect((await page.screenshot()).equals(named)).toBe(false)
  })

  test('separated storeys move apart and come back', async ({ page }) => {
    await open(page)
    await goTo(page, { elevation: 90 })
    const before = await page.screenshot()
    await page.evaluate(() => window.viewer.setDisplay({ apart: 2 }))
    await still(page)
    const now = await camera(page)
    // Between the storeys, 2 m apart, one sees the sky: at 3.8 m there was a glass railing.
    const [between, wall] = await colours(page, [onScreen(page, now, [7, 0, 3.8]), onScreen(page, now, [7, 0, 1.4])])
    expect(Math.min(...between!)).toBeGreaterThan(Math.min(...wall!))
    await page.evaluate(() => window.viewer.setDisplay({ apart: 0 }))
    await still(page)
    expect((await page.screenshot()).equals(before)).toBe(true)
  })

  test('the shadows follow the hour', async ({ page }) => {
    await open(page)
    // North is at the top of the plan. At 8 h (summer time) the sun is in the east, at 18 h in the west.
    await page.evaluate(async () => {
      const { houseScene } = await import('/e2e/fixtures/house.ts' as string) as typeof import('./fixtures/house')
      window.viewer.setScene({ ...houseScene, north: 90, location: { latitude: 48.85, longitude: 2.35 } })
    })
    // From high enough to see 4 m of ground around the house.
    await page.evaluate(() => window.viewer.setCamera({ position: [5, 2.49, 50], target: [5, 2.5, 0], field: 30 }, { instant: true }))
    const now = await camera(page)
    const beside = [onScreen(page, now, [-2.5, 2.5, 0]), onScreen(page, now, [12.5, 2.5, 0])]
    const at = async (time: string) => {
      await page.evaluate((time) => window.viewer.setDisplay({ sun: { date: new Date(time) } }), time)
      await still(page)
      return (await colours(page, beside)).map((tone) => tone[0]!)
    }
    const [west, east] = await at('2026-06-21T06:00:00Z')
    expect(west!).toBeLessThan(east! - 20)
    const [westLate, eastLate] = await at('2026-06-21T16:00:00Z')
    expect(eastLate!).toBeLessThan(westLate! - 20)
  })
})

test.describe('the visit', () => {
  test.skip(({ isMobile, hasTouch }) => isMobile || hasTouch, 'once is enough')

  test.use({ viewport: SMALL })

  const enter = async (page: Page, at: Spot3, heading: number) => {
    await page.evaluate(({ at, heading }) => {
      const seen: unknown[] = []
      Object.assign(window, { seen })
      window.viewer.on('visitor', (visitor) => seen.push(visitor))
      window.viewer.enter(at, heading)
    }, { at, heading })
    await still(page)
  }
  const visitor = (page: Page) => page.evaluate(() => (window as unknown as { seen: Array<{ room: string; storey: string; at: Spot3 }> }).seen.at(-1)!)

  test('goes in at the height of the eyes and comes back to the same view', async ({ page }) => {
    await open(page)
    const outside = await camera(page)
    await enter(page, [2, 1.5, 0], 0)
    expect(await page.evaluate(() => window.viewer.mode)).toBe('visit')
    expect((await camera(page)).position[2]).toBeCloseTo(1.62, 2)
    expect(await visitor(page)).toMatchObject({ storey: 'ground', room: 'salon' })
    await page.evaluate(() => window.viewer.leave())
    await still(page)
    const back = await camera(page)
    expect(gap(back.position, outside.position)).toBeLessThan(0.01)
    expect(await page.evaluate(() => window.viewer.mode)).toBe('maquette')
  })

  test('the keys walk, and a wall stops the visitor', async ({ page }) => {
    await open(page)
    await enter(page, [2, 1.5, 0], 180)
    await page.keyboard.down('z')
    await page.waitForTimeout(4000)
    await page.keyboard.up('z')
    await still(page)
    // The face of the west wall is at x = 0.2, and the visitor takes 0.2 m on each side.
    expect((await camera(page)).position[0]).toBeCloseTo(0.4, 1)
  })

  test('a click on the floor walks there through the door', async ({ page }) => {
    await open(page)
    await enter(page, [2, 2.45, 0], 0)
    // Seen through the closed door leaf nothing is touched beyond: the pad opens the way first.
    await page.evaluate(() => window.viewer.walk(1, 0))
    await page.waitForTimeout(3500)
    await page.evaluate(() => window.viewer.walk(0, 0))
    await still(page)
    expect((await visitor(page)).room).toBe('atelier')
    await enter(page, [6, 2.45, 0], 0)
    // From 1.62 m high, 3.3 m ahead is 26 degrees down: inside the picture, which shows 31 degrees below the horizon.
    const goal: Spot3 = [9.3, 1.5, 0]
    await page.mouse.click(...(onScreen(page, await camera(page), goal) as [number, number]))
    await page.waitForTimeout(3000)
    await still(page)
    const { at } = await visitor(page)
    expect(gap(at, goal)).toBeLessThan(0.1)
  })

  test('the walls stay in the picture in every direction', async ({ page }) => {
    await open(page)
    // From one corner of the living room to the opposite one, away from the window: brick, stone, oak and plaster are all warmer than the sky.
    for (const [at, heading] of [[[0.6, 0.6, 0], 45], [[3.4, 0.6, 0], 135], [[3.4, 0.6, 0], 100]] as const) {
      await enter(page, at, heading)
      const places = [40, 130, 210, 290, 380].flatMap((x) => [30, 110, 190, 280].map((y) => [x, y] as const))
      for (const [red, , blue] of await colours(page, places)) expect(red! - blue!, `heading ${heading}`).toBeGreaterThan(0)
    }
  })

  test('an image shows what the visitor sees', async ({ page }) => {
    await open(page)
    await enter(page, [0.6, 0.6, 0], 45)
    const places = [60, 160, 260, 360].flatMap((x) => [50, 150, 270].map((y) => [x, y] as const))
    const image = await colours(page, places)
    const screen = await page.evaluate(async ({ shot, places }) => {
      const picture = await createImageBitmap(new Blob([Uint8Array.from(atob(shot), (letter) => letter.charCodeAt(0))], { type: 'image/png' }))
      const paper = new OffscreenCanvas(picture.width, picture.height).getContext('2d')!
      paper.drawImage(picture, 0, 0)
      return places.map(([x, y]) => [...paper.getImageData(x, y, 1, 1).data])
    }, { shot: (await page.screenshot()).toString('base64'), places })
    // A line or a joint may be smoothed differently in one place or two.
    const same = places.filter((_, i) => [0, 1, 2].every((channel) => Math.abs(screen[i]![channel]! - image[i]![channel]!) <= 6))
    expect(same.length).toBeGreaterThanOrEqual(10)
  })

  test('a touch beside the floor does nothing', async ({ page }) => {
    await open(page)
    await enter(page, [2, 1.5, 0], 180)
    // The wall in front.
    await page.mouse.click(SMALL.width / 2, SMALL.height / 2)
    await still(page)
    expect(await selected(page)).toBeNull()
    expect((await visitor(page)).at[0]).toBeCloseTo(2, 2)
    await page.evaluate(() => window.viewer.leave())
    expect(await selected(page)).toBeNull()
  })

  test('a drag turns the head', async ({ page }) => {
    await open(page)
    await enter(page, [2, 1.5, 0], 0)
    const before = await camera(page)
    await page.mouse.move(210, 150)
    await page.mouse.down()
    await page.mouse.move(110, 150, { steps: 6 })
    await page.waitForTimeout(150)
    await page.mouse.up()
    await still(page)
    const after = await camera(page)
    expect(gap(before.position, after.position)).toBeLessThan(0.001)
    expect(gap(before.target, after.target)).toBeGreaterThan(0.2)
  })
})

test.describe('files', () => {
  test.skip(({ isMobile, hasTouch }) => isMobile || hasTouch, 'once is enough')

  test('an image larger than any canvas keeps the framing of the screen', async ({ page }) => {
    test.setTimeout(180_000)
    await open(page)
    await goTo(page, { elevation: 90 })
    // Placed as if by hand: only a standard view is framed again for its image.
    await page.evaluate(() => window.viewer.setCamera(window.viewer.camera(), { instant: true }))
    const wall = onScreen(page, await camera(page), [0, 0, 0])
    const result = await page.evaluate(async () => {
      const steps: number[] = []
      const image = await window.viewer.image({ width: 7680, height: 4320, soft: false, progress: (done) => steps.push(done) })
      const head = new DataView(await image.slice(0, 24).arrayBuffer())
      const picture = await createImageBitmap(image, { resizeWidth: 1536, resizeHeight: 864, resizeQuality: 'high' })
      const paper = new OffscreenCanvas(1536, 864).getContext('2d')!
      paper.drawImage(picture, 0, 0)
      const row = (y: number) => Array.from({ length: 1536 }, (_, x) => paper.getImageData(x, y, 1, 1).data[2]!)
      return { type: image.type, width: head.getUint32(16), height: head.getUint32(20), last: steps.at(-1), rises: steps.every((step, i) => i === 0 || step > steps[i - 1]!), row: row(560) }
    })
    expect(result).toMatchObject({ type: 'image/png', width: 7680, height: 4320, last: 1, rises: true })
    // The screen is 1440 by 900 and the image 16 by 9: the same height is seen, so the house is 864 / 900 as large around the middle.
    const expected = 768 + (wall[0] - 720) * (864 / 900)
    const edge = result.row.findIndex((blue, x) => x > 5 && Math.abs(blue - result.row[x - 3]!) > 25)
    expect(Math.abs(edge - expected)).toBeLessThan(5)
  })

  test('a standard view fills its image, whatever the shape of the screen', async ({ page }) => {
    await open(page)
    await goTo(page, { elevation: 90 })
    const row = await page.evaluate(async () => {
      const picture = await createImageBitmap(await window.viewer.image({ width: 600, height: 900, soft: false }))
      const paper = new OffscreenCanvas(600, 900).getContext('2d')!
      paper.drawImage(picture, 0, 0)
      return Array.from({ length: 600 }, (_, x) => paper.getImageData(x, 450, 1, 1).data[2]!)
    })
    // The screen is wide and the image is upright: with the framing of the screen both ends of the house would be cut off.
    const edges = row.flatMap((blue, x) => (x > 5 && Math.abs(blue - row[x - 3]!) > 25 ? [x] : []))
    expect(edges[0]!).toBeGreaterThan(10)
    expect(edges.at(-1)!).toBeLessThan(590)
    expect(edges.at(-1)! - edges[0]!).toBeGreaterThan(600 * 0.7)
  })

  test('a soft image tells how far it is and can be stopped', async ({ page }) => {
    await open(page)
    const result = await page.evaluate(async () => {
      const image = await window.viewer.image({ width: 160, height: 120, soft: true })
      const stop = new AbortController()
      let last = 0
      const stopped = await window.viewer.image({ width: 160, height: 120, soft: true, signal: stop.signal, progress: (done) => {
        last = done
        if (done > 0.1) stop.abort()
      } }).then(() => 'finished', (error: Error) => error.name)
      return { size: image.size, stopped, last }
    })
    expect(result.size).toBeGreaterThan(5000)
    expect(result.stopped).toBe('AbortError')
    expect(result.last).toBeLessThan(0.2)
    // The usual view goes on.
    const before = await page.evaluate(() => window.drawn)
    await page.evaluate(() => window.viewer.goTo('top', { instant: true }))
    await still(page)
    expect(await page.evaluate(() => window.drawn)).toBeGreaterThan(before)
  })

  test('the glb file is in metres with names and its height along y', async ({ page }) => {
    await open(page)
    const bytes = Buffer.from(await page.evaluate(async () => [...new Uint8Array(await (await window.viewer.glb()).arrayBuffer())]))
    expect(bytes.toString('latin1', 0, 4)).toBe('glTF')
    expect([bytes.readUInt32LE(4), bytes.readUInt32LE(8)]).toEqual([2, bytes.length])
    const json = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12))) as {
      nodes: Array<{ name?: string; mesh?: number }>
      meshes: Array<{ primitives: Array<{ attributes: { POSITION: number } }> }>
      accessors: Array<{ min: number[]; max: number[] }>
    }
    const spots = json.meshes.flatMap((mesh) => mesh.primitives.map((part) => json.accessors[part.attributes.POSITION]!))
    const low = [0, 1, 2].map((axis) => Math.min(...spots.map(({ min }) => min[axis]!)))
    const high = [0, 1, 2].map((axis) => Math.max(...spots.map(({ max }) => max[axis]!)))
    // 10 m along x, from the slab at -0.20 to the railing at 4.10 along y, and the 5 m of the plan along -z.
    expect(low.map((value) => Math.round(value * 100) / 100 + 0)).toEqual([0, -0.2, -5])
    expect(high.map((value) => Math.round(value * 100) / 100 + 0)).toEqual([10, 4.1, 0])
    expect(json.nodes.map(({ name }) => name)).toEqual(expect.arrayContaining(['RDC', 'R+1']))
  })
})

test.describe('memory and speed', () => {
  test.skip(({ isMobile, hasTouch }) => isMobile || hasTouch, 'once is enough')
  test.use({ viewport: SMALL })

  test('a hundred replacements leave nothing behind', async ({ page }) => {
    await open(page)
    const [before, after] = await page.evaluate(async () => {
      const { house, box } = await import('/e2e/fixtures/house.ts' as string) as typeof import('./fixtures/house')
      const frame = () => new Promise(requestAnimationFrame)
      const replace = (i: number) => {
        const wall = house().get('west')!
        // The wall grows and shrinks, with one box or two.
        const pieces = Array.from({ length: 1 + (i % 2) }, (_, n) => box('layer', 'brick', [0, 0.2 + n * 2, 0], [0.2, 2.2 + n * 2.6, 2.8]))
        window.viewer.setShapes(new Map([['west', { ...wall, pieces }]]))
      }
      const look = () => {
        const { textures, geometries, triangles } = window.viewer.stats()
        return { textures, geometries, triangles, programs: window.programs }
      }
      replace(1)
      await frame()
      await frame()
      const first = look()
      for (let i = 0; i < 100; i++) {
        replace(i)
        if (i % 10 === 0) await frame()
      }
      await frame()
      await frame()
      return [first, look()]
    })
    expect(after).toEqual(before)
  })

  test('the house comes back after the graphics card was lost', async ({ page }) => {
    await open(page)
    const before = await page.screenshot()
    await page.evaluate(async () => {
      const gl = document.querySelector('canvas')!.getContext('webgl2')!
      const card = gl.getExtension('WEBGL_lose_context')!
      const back = new Promise<void>((resolve) => void window.viewer.on('restored', () => resolve()))
      card.loseContext()
      await new Promise((resolve) => setTimeout(resolve, 200))
      card.restoreContext()
      await back
    })
    await still(page)
    expect((await page.screenshot()).equals(before)).toBe(true)
  })

  test('a viewer can be closed and opened again on the same canvas', async ({ page }) => {
    const noise: string[] = []
    page.on('console', (message) => void (/warning|error/.test(message.type()) && !/GPU stall/.test(message.text()) && noise.push(message.text())))
    await open(page)
    const before = await page.screenshot()
    const left = await page.evaluate(async () => {
      const [{ createViewer }, { textureOf }, { house, houseScene }] = await Promise.all([
        import('/src/view/index.ts' as string) as Promise<typeof import('../src/view')>,
        import('/src/library/index.ts' as string) as Promise<typeof import('../src/library')>,
        import('/e2e/fixtures/house.ts' as string) as Promise<typeof import('./fixtures/house')>,
      ])
      window.viewer.dispose()
      const { textures, geometries } = window.viewer.stats()
      const programs = window.programs
      window.viewer = createViewer(document.querySelector('canvas')!, { texture: textureOf })
      window.viewer.setScene(houseScene)
      window.viewer.setShapes(house())
      return { textures, geometries, programs }
    })
    expect(left).toEqual({ textures: 0, geometries: 0, programs: 0 })
    await still(page)
    expect((await page.screenshot()).equals(before)).toBe(true)
    expect(noise).toEqual([])
  })

  test('the villa takes less than 120 draw calls, and one wall is replaced in less than 10 ms', async ({ page }) => {
    await open(page, '?villa')
    // The most in one picture, while the shadows of a new cut are drawn as well.
    const calls = await page.evaluate(async () => {
      let most = 0
      for (const cut of [{ kind: 'vertical', angle: 270, offset: 1 }, { kind: 'horizontal', height: 4 }, null] as const) {
        window.viewer.setDisplay({ cut, labels: true })
        for (let i = 0; i < 8; i++) {
          await new Promise(requestAnimationFrame)
          most = Math.max(most, window.viewer.stats().drawCalls)
        }
      }
      return most
    })
    expect(calls).toBeGreaterThan(20)
    expect(calls).toBeLessThan(120)
    const time = await page.evaluate(async () => {
      const [{ createShaper }, { sampleVilla }] = await Promise.all([
        import('/src/shapes/index.ts' as string) as Promise<typeof import('../src/shapes')>,
        import('/src/samples/villa.ts' as string) as Promise<typeof import('../src/samples/villa')>,
      ])
      const shapes = (await createShaper()).update(sampleVilla())
      const walls = [...shapes].filter(([, shape]) => shape?.type === 'wall')
      const times = walls.map((wall) => {
        const start = performance.now()
        window.viewer.setShapes(new Map([wall]))
        return performance.now() - start
      })
      return times.sort((a, b) => a - b)[Math.floor(times.length / 2)]!
    })
    test.info().annotations.push({ type: 'replacement', description: `${time.toFixed(1)} ms` })
    expect(time).toBeLessThan(10)
  })
})

test('without movements for those who asked their device for it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page)
  const position = await page.evaluate(() => {
    window.viewer.goTo('top')
    return window.viewer.camera()
  })
  expect(Math.hypot(position.position[0] - position.target[0], position.position[1] - position.target[1])).toBeLessThan(0.2)
})
