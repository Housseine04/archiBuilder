import { picture } from './app.ts'
import { fingers, placeOf, type Spot } from './hands.ts'
import { must, until, wait } from './step.ts'
import type { Visitor } from './visitor.ts'

/** A visitor on foot, in the building. */

/** Degrees between the top and the bottom of the picture. Only a first guess: one looks again after each turn. */
const FIELD = 62
const NEAR = 0.25

export const map = ({ page }: Visitor) => page.getByRole('img', { name: /toucher pour s'y rendre/ })

/** One unit of the small plan is one metre, and y goes down. */
async function placeOn(visitor: Visitor) {
  const [x, y, turn] = ((await map(visitor).locator('g[transform]').getAttribute('transform')) ?? '').match(/-?[\d.]+/g)?.map(Number) ?? []
  must(x !== undefined && y !== undefined && turn !== undefined, 'the small plan does not show where one is')
  return { x, y: -y, heading: -turn }
}

/** Where one stands on the small plan, from the bottom left corner of its walls. */
export async function standing(visitor: Visitor): Promise<Spot> {
  const { x, y } = await placeOn(visitor)
  const corner = await map(visitor).locator('path').first().evaluate((walls) => {
    const { x, y, height } = (walls as SVGPathElement).getBBox()
    return [x, -y - height] as const
  })
  return [x - corner[0], y - corner[1]]
}

/** Walks like a visitor who watches the small plan: with a thumb on the pad, or with the arrow keys. `start` is where the visit began, in metres from a corner of the building. */
export async function walkerOf(visitor: Visitor, start: Spot) {
  const { page, device } = visitor
  const view = await placeOf(picture(visitor), 'The 3D view')
  const pad = await placeOf(page.getByRole('group', { name: 'Marcher' }), 'The pad to walk')
  const read = () => placeOn(visitor)
  const first = await read()
  async function gapTo([x, y]: Spot) {
    const now = await read()
    const [dx, dy] = [x - (start[0] + now.x - first.x), y - (start[1] + now.y - first.y)]
    const left = ((((Math.atan2(dy, dx) * 180) / Math.PI - now.heading) % 360) + 540) % 360 - 180
    return { far: Math.hypot(dx, dy), left }
  }

  async function face(to: Spot) {
    for (let i = 0; i < 12; i++) {
      const { left } = await gapTo(to)
      if (Math.abs(left) < 3) return
      if (device === 'laptop') {
        const key = left > 0 ? 'ArrowLeft' : 'ArrowRight'
        await page.keyboard.down(key)
        await wait(Math.abs(left) * 4)
        await page.keyboard.up(key)
      } else {
        // The picture follows the finger.
        const by = Math.max(-0.4 * view.width, Math.min(0.4 * view.width, (left / FIELD) * view.height))
        const [x, y] = [view.middle[0], view.y + view.height * 0.55]
        await fingers(visitor).drag([[x - by / 2, y]], [[x + by / 2, y]])
      }
      await wait(150)
    }
  }

  const go = async () => {
    if (device === 'laptop') return page.keyboard.down('ArrowUp')
    await fingers(visitor).down(pad.middle)
    await fingers(visitor).move([pad.middle[0], pad.y + 10])
  }
  const stop = () => (device === 'laptop' ? page.keyboard.up('ArrowUp') : fingers(visitor).up())

  return async function walkTo(...to: Spot) {
    await face(to)
    await go()
    let nearest = (await gapTo(to)).far
    for (let i = 0; i < 150 && nearest > NEAR; i++) {
      await wait(30)
      const { far } = await gapTo(to)
      // Past it, or against a wall.
      if (far > nearest + 0.2) break
      nearest = Math.min(nearest, far)
    }
    await stop()
    await wait(150)
  }
}

/** The words at the top of a visit: the room, then the storey. */
export async function isIn({ page }: Visitor, place: RegExp, words: string) {
  const said = async () => (await page.getByRole('status').allInnerTexts()).map((text) => text.replace(/\s+/g, ' ').trim())
  await until(said, (texts) => texts.some((text) => place.test(text)), (texts) => `${words}: the visit says « ${texts.join(' ')} »`)
}
