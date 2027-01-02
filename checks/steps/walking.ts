import { button, needs, open, press, pressButton, see, seeGone } from '../app.ts'
import { placeOf, type Spot } from '../hands.ts'
import type { BrowserStep } from '../step.ts'
import type { Visitor } from '../visitor.ts'
import { isIn, map, walkerOf } from '../walker.ts'

/** The visit starts in the middle of the hall, this far from the south-west corner of the villa, in metres. */
const START: Spot = [4.2, 3]

/** The door of the study is in the wall at x = 3,00 m, between 2,60 m and 3,50 m. */
async function enterStudy(visitor: Visitor) {
  await open(visitor)
  await pressButton(visitor, 'Visite')
  await isIn(visitor, /^Entrée ?RDC$/, 'the visit does not start in the hall')
  await see(map(visitor), 'The small plan')
  const walkTo = await walkerOf(visitor, START)
  await walkTo(3.6, 3.05)
  await walkTo(1.8, 3.05)
  await isIn(visitor, /^Bureau ?RDC$/, 'one does not pass the door of the study')
  return walkTo
}

export const walking: BrowserStep[] = [
  {
    name: 'one visits the villa, through a door and up the stairs', on: ['ipad'], sharpness: 0.2, limit: 120,
    async run(visitor) {
      const walkTo = await enterStudy(visitor)
      // Back, then up the eighteen steps: north, across, and south.
      await walkTo(3.6, 3.05)
      await walkTo(4.2, 5.6)
      await walkTo(5.7, 5.8)
      await walkTo(5.7, 8.4)
      await isIn(visitor, /^Cage d'escalier ?RDC$/, 'one does not reach the stairs')
      await walkTo(5.7, 10.3)
      await walkTo(6.95, 10.4)
      await walkTo(7, 8)
      await isIn(visitor, /R\+1$/, 'the stairs do not lead to the first floor')

      await pressButton(visitor, 'Quitter la visite')
      await see(button(visitor, 'Étages'), 'The view from outside')
    },
  },
  {
    name: 'with the keyboard one walks through a door, and Escape ends the visit', on: ['laptop'], sharpness: 0.2, limit: 80,
    async run(visitor) {
      await enterStudy(visitor)
      await visitor.page.keyboard.press('Escape')
      await see(button(visitor, 'Étages'), 'The view from outside')
    },
  },
  {
    name: 'a visit begins again where « Commencer ici » was pressed, until that start is removed', on: ['ipad'], sharpness: 0.2, limit: 120,
    async run(visitor) {
      await open(visitor)
      await pressButton(visitor, 'Visite')
      await see(map(visitor), 'The small plan')
      await needs(button(visitor, 'Commencer ici'), 'the choice of where a visit begins')
      const { x, y, width, height } = await placeOf(map(visitor), 'The small plan')
      await visitor.page.touchscreen.tap(x + width * 0.27, y + height * 0.22)
      await isIn(visitor, /^Cuisine ?RDC$/, 'a touch on the kitchen does not lead there')
      await pressButton(visitor, 'Commencer ici')
      await see(button(visitor, 'Retirer le départ'), 'The way to remove the start')
      for (const [start, problem] of [[/^Cuisine ?RDC$/, 'the visit does not begin in the kitchen, where it was asked'], [/^Entrée ?RDC$/, 'without a start, the visit does not begin behind the front door']] as const) {
        await pressButton(visitor, 'Quitter la visite')
        await see(button(visitor, 'Étages'), 'The view from outside')
        await pressButton(visitor, 'Visite')
        await isIn(visitor, start, problem)
        if (await button(visitor, 'Retirer le départ').isVisible()) {
          await pressButton(visitor, 'Retirer le départ')
          await seeGone(button(visitor, 'Retirer le départ'), '« Retirer le départ »')
        }
      }
    },
  },
  {
    name: 'a touch on the small plan goes to that room', on: ['phone'], sharpness: 0.2, limit: 60,
    async run(visitor) {
      await open(visitor)
      await pressButton(visitor, 'Visite')
      await see(map(visitor), 'The small plan')
      const { x, y, width, height } = await placeOf(map(visitor), 'The small plan')
      // The kitchen is in the north-west corner.
      await visitor.page.touchscreen.tap(x + width * 0.27, y + height * 0.22)
      await isIn(visitor, /^Cuisine ?RDC$/, 'a touch on the kitchen does not lead there')
      await press(visitor, visitor.page.getByRole('group', { name: "Aller à l'étage" }).getByRole('button', { name: 'R+2' }), 'The button « R+2 »')
      await isIn(visitor, /R\+2$/, '« R+2 » does not lead to the last storey')
    },
  },
]
