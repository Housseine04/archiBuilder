import { button, field, open, panel, picture, press, pressButton, see, valueOf, type } from '../app.ts'
import { undo } from '../board.ts'
import { fingers, placeOf, point, tip, type Spot } from '../hands.ts'
import { boxOf, heightOf, isSame, widthOf, type Box } from '../picture.ts'
import { must, until, type BrowserStep } from '../step.ts'
import type { Visitor } from '../visitor.ts'

/** The south façade of the villa: 14,90 m wide with its walls, and 9,75 m high. */
const FACADE = { width: 14.9, height: 9.75 }
/** The middle of window F1.1, from the west corner and from the ground. It is 1,80 m wide. */
const WINDOW = { x: 2.5, z: 4.8, width: 1.8 }

/** A change takes a moment to reach the picture, and the processor to draw it. */
const PATIENCE = 30_000

async function southFacade(visitor: Visitor): Promise<Box> {
  await pressButton(visitor, 'Vues')
  await pressButton(visitor, 'Façade sud')
  const box = await boxOf(visitor, 'ink')
  must(box !== null, 'the south façade is empty')
  return box
}

const ratioOf = (box: Box) => heightOf(box) / widthOf(box)
const isNear = (value: number, wanted: number, share: number) => Math.abs(value / wanted - 1) < share

/** Waits until the building is drawn as it should. */
async function looks(visitor: Visitor, isRight: (box: Box) => boolean, wrong: (box: Box) => string): Promise<Box> {
  const box = await until(() => boxOf(visitor, 'ink'), (box) => box !== null && isRight(box), (box) => (box ? wrong(box) : 'the building is not in the picture'), PATIENCE)
  return box!
}

async function selectedWidth(visitor: Visitor, isRight: (width: number) => boolean, wrong: (width: number) => string): Promise<number> {
  return until(async () => widthOf(await boxOf(visitor, 'selected') ?? { left: 0, right: 0, top: 0, bottom: 0 }), isRight, (width) => (width > 0 ? wrong(width) : 'the element in use is not marked in the picture'), PATIENCE)
}

/** Opens the example and touches its window F1.1 on the south façade. */
async function touchWindow(visitor: Visitor) {
  await open(visitor)
  const facade = await southFacade(visitor)
  const view = await placeOf(picture(visitor), 'The 3D view')
  const metre = widthOf(facade) / FACADE.width
  await point(visitor, [view.x + facade.left + WINDOW.x * metre, view.y + facade.bottom - WINDOW.z * metre])
  await see(visitor.page.getByRole('heading', { name: 'F1.1' }), 'The window F1.1, touched in the picture,')
}

/** Colours passed on the way to the last one, as a hand moves in a picker. */
const TRIED = ['#7a4b32', '#7a5b32', '#7a6b32', '#6b7a32']

export const building: BrowserStep[] = [
  {
    name: 'the villa appears whole', on: ['ipad', 'laptop', 'phone'], sharpness: 0.5, limit: 90,
    async run(visitor) {
      const start = Date.now()
      await open(visitor)
      const took = (Date.now() - start) / 1000
      await see(visitor.page.getByRole('banner').getByText("Villa d'exemple"), 'The name of the villa')
      const { width, height } = await placeOf(picture(visitor), 'The 3D view')
      const box = await looks(visitor, (box) => widthOf(box) > width * 0.5, () => 'the villa fills less than half of the width of the picture')
      must(box.left > 0 && box.right < width && box.top > 0 && box.bottom < height, 'the villa is cut by the edge of the picture')
      must(await button(visitor, 'Annuler').isDisabled(), 'something can be undone although nothing was changed')
      const isWide = await visitor.page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
      must(!isWide, 'the page is wider than the screen')
      return `after ${took.toFixed(1).replace('.', ',')} s, drawn without a graphics card`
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
      // 3,20 / 14,90 = 0,21. The porch in front looks a little larger.
      await looks(visitor, (box) => ratioOf(box) > 0.18 && ratioOf(box) < 0.26, (box) => `the ground floor alone has a height of ${ratioOf(box).toFixed(2)} times its width instead of 0.21`)
      await pressButton(visitor, 'Tout le bâtiment')
      await looks(visitor, (box) => isNear(heightOf(box), heightOf(whole), 0.03), () => 'the other storeys do not come back')
    },
  },
  {
    name: 'a window touched in the picture becomes wider, then is put back', on: ['ipad', 'laptop', 'phone'], sharpness: 0.5, limit: 100,
    async run(visitor) {
      await touchWindow(visitor)
      const before = await selectedWidth(visitor, (width) => width > 0, () => '')
      const width = field(visitor, 'Largeur')
      await valueOf(width, 'The width of the window', '1,80')
      await type(visitor, width, 'The width of the window', '2,40')
      // 2,40 / 1,80 = 1,33
      await selectedWidth(visitor, (after) => isNear(after / before, 2.4 / WINDOW.width, 0.06), (after) => `from 1,80 m to 2,40 m the window became ${(after / before).toFixed(2)} times as wide in the picture instead of 1.33`)
      await pressButton(visitor, 'Annuler')
      await valueOf(width, 'After « Annuler », the width of the window', '1,80')
      await selectedWidth(visitor, (after) => isNear(after, before, 0.04), () => 'after « Annuler » the picture keeps the wide window')
    },
  },
  {
    name: 'colours tried in a picker keep their field open, and make one step to undo', on: ['ipad', 'laptop', 'phone'], sharpness: 0.5, limit: 100,
    async run(visitor) {
      await touchWindow(visitor)
      await press(visitor, panel(visitor).getByText('Couleur du cadre', { exact: true }), 'The fold « Couleur du cadre »')
      const colour = panel(visitor).locator('input[type=color]')
      await see(colour, 'The field of another colour')
      const before = await colour.inputValue()
      // Safari says « input » and « change » at every colour as long as its picker is open, and closes it when the field is made again.
      const isKept = await colour.evaluate(async (input: HTMLInputElement, tried) => {
        const write = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
        for (const one of tried) {
          write.call(input, one)
          input.dispatchEvent(new Event('input', { bubbles: true }))
          input.dispatchEvent(new Event('change', { bubbles: true }))
          await new Promise((done) => setTimeout(done, 60))
          if (!input.isConnected) return false
        }
        return true
      }, TRIED)
      must(isKept, 'the field of the colour was made again while colours were tried: on Safari its picker closes')
      await until(() => undo(visitor).isEnabled(), Boolean, () => 'the colour that was chosen did not reach the project', PATIENCE)
      await valueOf(colour, 'The colour of the frame', TRIED.at(-1)!)
      await pressButton(visitor, 'Annuler')
      await until(() => undo(visitor).isDisabled(), Boolean, () => 'the colours tried in one go made more than one step to undo', PATIENCE)
      await valueOf(colour, 'After « Annuler », the field of the colour', before)
    },
  },
  {
    name: 'the hand turns the building and moves it away, and the Pencil never moves it', on: ['ipad', 'laptop'], sharpness: 0.3, limit: 90,
    async run(visitor) {
      await open(visitor)
      await pressButton(visitor, 'Vues')
      await pressButton(visitor, 'Angle')
      const first = await boxOf(visitor, 'ink')
      must(first !== null, 'the building is not in the picture')
      const { middle: [x, y] } = await placeOf(picture(visitor), 'The 3D view')
      const across: [Spot, Spot] = [[x - 150, y + 50], [x + 150, y + 30]]
      const isTouch = visitor.device === 'ipad'
      if (isTouch) {
        await tip(visitor).drag(...across)
        must(isSame(await boxOf(visitor, 'ink'), first), 'the Pencil moved the building')
        await fingers(visitor).drag([across[0]], [across[1]])
      } else await tip(visitor).drag(...across)
      const second = await looks(visitor, (box) => !isSame(box, first), () => `${isTouch ? 'a finger' : 'the mouse'} does not turn the building`)
      if (isTouch) await fingers(visitor).drag([[x - 200, y], [x + 200, y]], [[x - 120, y], [x + 120, y]])
      else {
        await visitor.page.mouse.move(x, y)
        await visitor.page.mouse.wheel(0, 240)
      }
      // Fingers from 400 points apart to 240: 0,60. The wheel does a little less.
      const shareOf = (box: Box) => widthOf(box) / widthOf(second)
      await looks(visitor, (box) => shareOf(box) > 0.4 && shareOf(box) < 0.85, (box) => `after ${isTouch ? 'two fingers came together' : 'a turn of the wheel'} the building has ${shareOf(box).toFixed(2)} times its width`)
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
