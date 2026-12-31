import type { Page } from '@playwright/test'
import { FIELD } from '../../src/view/constants'
import { canvas } from './app'
import { fingers } from './hands'

/** Someone who visits the building with what the device has: a thumb to look around, or the arrow keys, and the pad to walk. */
export async function visitorOf(page: Page, start: { x: number; y: number }, hasTouch: boolean) {
  const marker = page.locator('.map-visitor')
  const session = await page.context().newCDPSession(page)
  const view = (await canvas(page).boundingBox())!
  const pad = (await page.getByRole('group', { name: 'Marcher' }).boundingBox())!

  /** Read on the small plan, on which one unit is one metre and y goes down. */
  const read = async () => {
    const [x, y, turn] = (await marker.getAttribute('transform'))!.match(/-?[\d.]+/g)!.map(Number)
    return { x: x!, y: -y!, heading: -turn! }
  }
  const first = await read()
  const at = async () => {
    const { x, y, heading } = await read()
    return { x: start.x + x - first.x, y: start.y + y - first.y, heading }
  }

  /** Degrees to turn to the left to face a place. */
  async function leftTo(x: number, y: number) {
    const now = await at()
    const wanted = (Math.atan2(y - now.y, x - now.x) * 180) / Math.PI
    return ((((wanted - now.heading) % 360) + 540) % 360) - 180
  }

  async function face(x: number, y: number) {
    for (let i = 0; i < 12; i++) {
      const left = await leftTo(x, y)
      if (Math.abs(left) < 3) return
      if (hasTouch) {
        // The picture follows the finger: its height is the whole field of view.
        const by = Math.max(-0.4 * view.width, Math.min(0.4 * view.width, (left / FIELD.visit) * view.height))
        const [middle, row] = [view.x + view.width / 2, view.y + view.height * 0.55]
        await fingers(session).drag([[middle - by / 2, row]], [[middle + by / 2, row]])
      } else {
        const key = left > 0 ? 'ArrowLeft' : 'ArrowRight'
        await page.keyboard.down(key)
        await page.waitForTimeout(Math.abs(left) * 4)
        await page.keyboard.up(key)
      }
      await page.waitForTimeout(150)
    }
  }

  return {
    async walkTo(x: number, y: number) {
      await face(x, y)
      const gap = async () => {
        const now = await at()
        return Math.hypot(x - now.x, y - now.y)
      }
      const [middle, centre] = [pad.x + pad.width / 2, pad.y + pad.height / 2]
      await page.mouse.move(middle, centre)
      await page.mouse.down()
      await page.mouse.move(middle, pad.y + 10)
      let nearest = await gap()
      for (let i = 0; i < 150 && nearest > 0.25; i++) {
        await page.waitForTimeout(30)
        const now = await gap()
        // Past it, or against a wall.
        if (now > nearest + 0.2) break
        nearest = Math.min(nearest, now)
      }
      await page.mouse.up()
      await page.waitForTimeout(150)
    },
  }
}
