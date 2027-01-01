import { button, field, open, picture, press, pressButton, see, valueOf, type } from '../app.ts'
import { fingers, placeOf, point, tip, type Spot } from '../hands.ts'
import { boxIn, boxOf, heightOf, still, widthOf, type Box } from '../picture.ts'
import { must, type BrowserStep } from '../step.ts'
import type { Visitor } from '../visitor.ts'

/** The south façade of the villa: 14,90 m wide with its walls, and 9,75 m high. */
const FACADE = { width: 14.9, height: 9.75 }
/** The middle of window F1.1, from the west corner and from the ground. It is 1,80 m wide. */
const WINDOW = { x: 2.5, z: 4.8, width: 1.8 }

async function southFacade(visitor: Visitor): Promise<Box> {
  await pressButton(visitor, 'Vues')
  await pressButton(visitor, 'Façade sud')
  const box = await boxOf(visitor, 'ink')
  must(box !== null, 'the south façade is empty')
  return box
}

const ratioOf = (box: Box) => heightOf(box) / widthOf(box)
const isNear = (value: number, wanted: number, share: number) => Math.abs(value / wanted - 1) < share

async function selectedWidth(visitor: Visitor): Promise<number> {
  const box = await boxOf(visitor, 'selected')
  must(box !== null, 'the element in use is not marked in the picture')
  return widthOf(box)
}

export const building: BrowserStep[] = [
  {
    name: 'the villa appears whole', on: ['ipad', 'laptop', 'phone'], sharpness: 1, limit: 70,
    async run(visitor) {
      const start = Date.now()
      await open(visitor)
      const took = (Date.now() - start) / 1000
      await see(visitor.page.getByRole('banner').getByText("Villa d'exemple"), 'The name of the villa')
      const box = await boxIn(visitor, await still(visitor), 'ink')
      const { width, height } = await placeOf(picture(visitor), 'The 3D view')
      must(box !== null, 'the 3D view is empty')
      must(widthOf(box) > width * 0.5, 'the villa fills less than half of the width of the picture')
      must(box.left > 0 && box.right < width && box.top > 0 && box.bottom < height, 'the villa is cut by the edge of the picture')
      must(await button(visitor, 'Annuler').isDisabled(), 'something can be undone although nothing was changed')
      const isWide = await visitor.page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
      must(!isWide, 'the page is wider than the screen')
      return `after ${took.toFixed(1).replace('.', ',')} s`
    },
  },
  {
    name: 'one storey is shown alone', on: ['ipad', 'phone'], sharpness: 0.5, limit: 90,
    async run(visitor) {
      await open(visitor)
      const whole = await southFacade(visitor)
      // 9,75 / 14,90 = 0,65. The last storey stands back, so it looks a little smaller.
      must(isNear(ratioOf(whole), FACADE.height / FACADE.width, 0.14), `the south façade has a height of ${ratioOf(whole).toFixed(2)} times its width instead of 0.65`)
      await pressButton(visitor, 'Étages')
      await pressButton(visitor, 'RDC ±0,00')
      const ground = await boxOf(visitor, 'ink')
      must(ground !== null, 'nothing is left of the building')
      // 3,20 / 14,90 = 0,21. The porch in front looks a little larger.
      must(ratioOf(ground) > 0.18 && ratioOf(ground) < 0.26, `the ground floor alone has a height of ${ratioOf(ground).toFixed(2)} times its width instead of 0.21`)
      await pressButton(visitor, 'Tout le bâtiment')
      const again = await boxOf(visitor, 'ink')
      must(again !== null && isNear(heightOf(again), heightOf(whole), 0.03), 'the other storeys do not come back')
    },
  },
  {
    name: 'a window touched in the picture becomes wider, then is put back', on: ['ipad', 'laptop', 'phone'], sharpness: 0.5, limit: 90,
    async run(visitor) {
      await open(visitor)
      const facade = await southFacade(visitor)
      const view = await placeOf(picture(visitor), 'The 3D view')
      const metre = widthOf(facade) / FACADE.width
      await point(visitor, [view.x + facade.left + WINDOW.x * metre, view.y + facade.bottom - WINDOW.z * metre])
      await see(visitor.page.getByRole('heading', { name: 'F1.1' }), 'The window F1.1, touched in the picture,')
      const before = await selectedWidth(visitor)
      const width = field(visitor, 'Largeur')
      await valueOf(width, 'The width of the window', '1,80')
      await type(visitor, width, 'The width of the window', '2,40')
      const after = await selectedWidth(visitor)
      // 2,40 / 1,80 = 1,33
      must(isNear(after / before, 2.4 / WINDOW.width, 0.06), `from 1,80 m to 2,40 m the window became ${(after / before).toFixed(2)} times as wide in the picture instead of 1.33`)
      await pressButton(visitor, 'Annuler')
      await valueOf(width, 'After « Annuler », the width of the window', '1,80')
      must(isNear(await selectedWidth(visitor), before, 0.03), 'after « Annuler » the picture keeps the wide window')
      await pressButton(visitor, 'Rétablir')
      await valueOf(width, 'After « Rétablir », the width of the window', '2,40')
    },
  },
  {
    name: 'the hand turns the building and moves it away, and the Pencil never moves it', on: ['ipad', 'laptop'], sharpness: 0.5, limit: 90,
    async run(visitor) {
      await open(visitor)
      await pressButton(visitor, 'Vues')
      await pressButton(visitor, 'Angle')
      const first = await still(visitor)
      const { middle: [x, y] } = await placeOf(picture(visitor), 'The 3D view')
      const across: [Spot, Spot] = [[x - 150, y + 50], [x + 150, y + 30]]
      const isTouch = visitor.device === 'ipad'
      if (isTouch) {
        await tip(visitor).drag(...across)
        must((await still(visitor)).equals(first), 'the Pencil moved the building')
        await fingers(visitor).drag([across[0]], [across[1]])
      } else await tip(visitor).drag(...across)
      const second = await still(visitor)
      must(!second.equals(first), `${isTouch ? 'a finger' : 'the mouse'} does not turn the building`)
      const before = await boxIn(visitor, second, 'ink')
      if (isTouch) await fingers(visitor).drag([[x - 200, y], [x + 200, y]], [[x - 120, y], [x + 120, y]])
      else {
        await visitor.page.mouse.move(x, y)
        await visitor.page.mouse.wheel(0, 240)
      }
      const after = await boxOf(visitor, 'ink')
      must(before !== null && after !== null, 'the building is lost')
      // Fingers from 400 points apart to 240: 0,60. The wheel does a little less.
      const share = widthOf(after) / widthOf(before)
      must(share > 0.4 && share < 0.85, `after ${isTouch ? 'two fingers came together' : 'a turn of the wheel'} the building has ${share.toFixed(2)} times its width`)
    },
  },
  {
    name: 'a touch in the picture leaves no frame around it', on: ['ipad', 'laptop'], sharpness: 0.3, limit: 40,
    async run(visitor) {
      await open(visitor)
      const { middle: [x, y] } = await placeOf(picture(visitor), 'The 3D view')
      const across: [Spot, Spot] = [[x - 100, y], [x + 100, y]]
      if (visitor.device === 'ipad') await fingers(visitor).drag([across[0]], [across[1]])
      else await tip(visitor).drag(...across)
      const frame = await picture(visitor).evaluate((view) => getComputedStyle(view).outlineStyle)
      must(frame === 'none', 'the first touch draws a green frame around the whole 3D view, which is the mark of the keyboard')
    },
  },
]
