import type { CDPSession, Page } from '@playwright/test'
import { axesOf, dot, eyeOf, fromCamera, RAD, type Spot3 } from '../../src/view/frame'
import type { SavedCamera, Viewer } from '../../src/view/types'

declare global {
  interface Window {
    viewer: Viewer
    ready: Promise<void>
    /** Number of draw calls since the page opened, and of programs in use on the graphics card. */
    drawn: number
    programs: number
  }
}

export type Spot = readonly [x: number, y: number]

/** Opens the test page and waits until its picture is finished. */
export async function open(page: Page, query = '') {
  await page.addInitScript(() => {
    window.drawn = window.programs = 0
    const { drawElements, drawElementsInstanced, createProgram, deleteProgram } = WebGL2RenderingContext.prototype
    WebGL2RenderingContext.prototype.createProgram = function () {
      window.programs++
      return createProgram.call(this)
    }
    WebGL2RenderingContext.prototype.deleteProgram = function (program) {
      window.programs--
      deleteProgram.call(this, program)
    }
    WebGL2RenderingContext.prototype.drawElements = function (...all) {
      window.drawn++
      drawElements.apply(this, all)
    }
    WebGL2RenderingContext.prototype.drawElementsInstanced = function (...all) {
      window.drawn++
      drawElementsInstanced.apply(this, all)
    }
  })
  await page.goto(`/e2e/fixtures/view.html${query}`)
  await page.evaluate(() => window.ready)
  await still(page)
}

/** Computed without a graphics card, a large picture takes a second. What depends on time is tested in a small window. */
export const SMALL = { width: 420, height: 315 }

/** Waits until nothing is drawn any more. */
export async function still(page: Page) {
  await page.evaluate(async () => {
    const wait = (time: number) => new Promise((resolve) => setTimeout(resolve, time))
    for (let before = -1; before !== window.drawn;) {
      before = window.drawn
      await wait(500)
      await new Promise(requestAnimationFrame)
    }
  })
}

export const camera = (page: Page): Promise<SavedCamera> => page.evaluate(() => window.viewer.camera())

/** Where a point of the project is on the screen, with the camera given. */
export function onScreen(page: Page, saved: SavedCamera, point: Spot3): Spot {
  const { width, height } = page.viewportSize()!
  const view = fromCamera(saved)
  const { forward, right, up } = axesOf(view)
  const eye = eyeOf(view)
  const to: Spot3 = [point[0] - eye[0], point[1] - eye[1], point[2] - eye[2]]
  const half = Math.tan((view.field / 2) * RAD) * dot(to, forward)
  return [width / 2 + (dot(to, right) / half) * (height / 2), height / 2 - (dot(to, up) / half) * (height / 2)]
}

/** Fingers on the glass. Each list is where they are at one moment. */
export function fingers(session: CDPSession) {
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', spots: readonly Spot[]) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: spots.map(([x, y], id) => ({ x, y, id })) })
  return {
    async down(...spots: Spot[]) { await send('touchStart', spots) },
    async move(...spots: Spot[]) { await send('touchMove', spots) },
    async up() { await send('touchEnd', []) },
    async drag(from: readonly Spot[], to: readonly Spot[], steps = 6) {
      await send('touchStart', from)
      for (let i = 1; i <= steps; i++) {
        await send('touchMove', from.map(([x, y], n): Spot => [x + ((to[n]![0] - x) * i) / steps, y + ((to[n]![1] - y) * i) / steps]))
      }
      // The fingers rest before they leave, so that nothing glides.
      await new Promise((resolve) => setTimeout(resolve, 120))
      await send('touchEnd', [])
    },
    async tap(at: Spot, times = 1) {
      // Sent without waiting for the page, as a finger does.
      await Promise.all(Array.from({ length: times }, () => [send('touchStart', [at]), send('touchEnd', [])]).flat())
    },
  }
}

export function pencil(session: CDPSession) {
  const send = (type: 'mousePressed' | 'mouseMoved' | 'mouseReleased', [x, y]: Spot) =>
    session.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, pointerType: 'pen' })
  return {
    down: (at: Spot) => send('mousePressed', at),
    move: (at: Spot) => send('mouseMoved', at),
    up: (at: Spot) => send('mouseReleased', at),
  }
}

/** The colours of the picture at some places of the screen, each from 0 to 255. */
export function colours(page: Page, spots: readonly Spot[]): Promise<number[][]> {
  const { width, height } = page.viewportSize()!
  return page.evaluate(async ({ width, height, spots }) => {
    const picture = await createImageBitmap(await window.viewer.image({ width, height, soft: false }))
    const paper = new OffscreenCanvas(width, height).getContext('2d')!
    paper.drawImage(picture, 0, 0)
    return spots.map(([x, y]) => [...paper.getImageData(Math.round(x), Math.round(y), 1, 1).data.slice(0, 3)])
  }, { width, height, spots })
}
