import { button, open, picture, press, pressButton, see } from '../app.ts'
import { fingers, placeOf, type Spot } from '../hands.ts'
import { must, until, wait, type BrowserStep } from '../step.ts'
import type { Visitor } from '../visitor.ts'

/** The visit starts in the middle of the hall, this far from the south-west corner of the villa, in metres. */
const START = { x: 4.2, y: 3 }
/** Degrees between the top and the bottom of the picture. Only a first guess: one looks again after each turn. */
const FIELD = 62
const NEAR = 0.25

/** The words at the top: the room, then the storey. */
const placeNamed = ({ page }: Visitor, words: string | RegExp) => page.getByRole('status').filter({ hasText: words })
const map = ({ page }: Visitor) => page.getByRole('img', { name: /toucher pour s'y rendre/ })

/** Walks like a visitor who watches the small plan: with a thumb on the pad, or with the arrow keys. */
async function walkerOf(visitor: Visitor) {
  const { page, device } = visitor
  const view = await placeOf(picture(visitor), 'The 3D view')
  const pad = await placeOf(page.getByRole('group', { name: 'Marcher' }), 'The pad to walk')
  const marker = map(visitor).locator('g[transform]')

  /** One unit of the small plan is one metre, and y goes down. */
  async function read() {
    const [x, y, turn] = ((await marker.getAttribute('transform')) ?? '').match(/-?[\d.]+/g)?.map(Number) ?? []
    must(x !== undefined && y !== undefined && turn !== undefined, 'the small plan does not show where one is')
    return { x, y: -y, heading: -turn }
  }
  const first = await read()
  async function gapTo([x, y]: Spot) {
    const now = await read()
    const [dx, dy] = [x - (START.x + now.x - first.x), y - (START.y + now.y - first.y)]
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

async function isIn(visitor: Visitor, place: string | RegExp, words: string) {
  const all = visitor.page.getByRole('status')
  await until(() => placeNamed(visitor, place).count(), (count) => count > 0, () => words)
    .catch(async (error: Error) => { error.message += `: the visit says « ${(await all.allInnerTexts()).join(' ').replace(/\s+/g, ' ').trim()} »`; throw error })
}

/** The door of the study is in the wall at x = 3,00 m, between 2,60 m and 3,50 m. */
async function enterStudy(visitor: Visitor) {
  await open(visitor)
  await pressButton(visitor, 'Visite')
  await isIn(visitor, /^Entrée\s*RDC$/, 'the visit does not start in the hall')
  await see(map(visitor), 'The small plan')
  const walkTo = await walkerOf(visitor)
  await walkTo(3.6, 3.05)
  await walkTo(1.8, 3.05)
  await isIn(visitor, /^Bureau\s*RDC$/, 'one does not pass the door of the study')
  return walkTo
}

export const walking: BrowserStep[] = [
  {
    name: 'one visits the villa, through a door and up the stairs', on: ['ipad'], sharpness: 0.3, limit: 120,
    async run(visitor) {
      const walkTo = await enterStudy(visitor)
      // Back, then up the eighteen steps: north, across, and south.
      await walkTo(3.6, 3.05)
      await walkTo(4.2, 5.6)
      await walkTo(5.7, 5.8)
      await walkTo(5.7, 8.4)
      await isIn(visitor, /^Cage d'escalier\s*RDC$/, 'one does not reach the stairs')
      await walkTo(5.7, 10.3)
      await walkTo(6.95, 10.4)
      await walkTo(7, 8)
      await isIn(visitor, /R\+1$/, 'the stairs do not lead to the first floor')

      await pressButton(visitor, 'Quitter la visite')
      await see(button(visitor, 'Étages'), 'The view from outside')
    },
  },
  {
    name: 'with the keyboard one walks through a door, and Escape ends the visit', on: ['laptop'], sharpness: 0.3, limit: 80,
    async run(visitor) {
      await enterStudy(visitor)
      await visitor.page.keyboard.press('Escape')
      await see(button(visitor, 'Étages'), 'The view from outside')
    },
  },
  {
    name: 'a touch on the small plan goes to that room', on: ['phone'], sharpness: 0.3, limit: 60,
    async run(visitor) {
      await open(visitor)
      await pressButton(visitor, 'Visite')
      await see(map(visitor), 'The small plan')
      const { x, y, width, height } = await placeOf(map(visitor), 'The small plan')
      // The kitchen is in the north-west corner.
      await visitor.page.touchscreen.tap(x + width * 0.27, y + height * 0.22)
      await isIn(visitor, /^Cuisine\s*RDC$/, 'a touch on the kitchen does not lead there')
      await press(visitor, visitor.page.getByRole('group', { name: "Aller à l'étage" }).getByRole('button', { name: 'R+2' }), 'The button « R+2 »')
      await isIn(visitor, /R\+2$/, '« R+2 » does not lead to the last storey')
    },
  },
]
