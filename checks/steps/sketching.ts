import { button, dialog, needs, open, press, pressButton, see } from '../app.ts'
import { fingers, placeOf, tip, type Spot } from '../hands.ts'
import { boxIn, heightOf } from '../picture.ts'
import { must, until, wait, type BrowserStep } from '../step.ts'
import type { Visitor } from '../visitor.ts'

const board = ({ page }: Visitor) => page.getByRole('application', { name: 'Plan à dessiner' })
const tracing = ({ page }: Visitor) => page.getByRole('group', { name: 'Tracé en cours' })
const length = (visitor: Visitor) => tracing(visitor).getByRole('button', { name: /^Longueur/ })
/** The plan glides to its new place. */
const SETTLES = 700

interface Stroke {
  from: Spot
  to: Spot
  /** How high the dark line is between the two ends, in points of the screen. Null when nothing is drawn there. */
  height(): Promise<number | null>
}

/** The screen « Dessin », with a wall chosen, and a free place on the left of the villa where one can be drawn from top to bottom. */
async function prepare(visitor: Visitor): Promise<Stroke> {
  await open(visitor)
  await needs(button(visitor, 'Dessin'), 'a screen « Dessin »')
  await pressButton(visitor, 'Dessin')
  await see(board(visitor), 'The plan to draw on')
  await pressButton(visitor, 'Mur')
  await visitor.page.getByLabel('Composition').selectOption({ label: 'Mur porteur intérieur' })
  await pressButton(visitor, 'Réduire')
  await wait(SETTLES)
  const { x, y, width, height } = await placeOf(board(visitor), 'The plan to draw on')
  const [from, to]: [Spot, Spot] = [[x + width * 0.12, y + height * 0.35], [x + width * 0.12, y + height * 0.65]]
  const around = { x: from[0] - 20, y: from[1] - 40, width: 40, height: to[1] - from[1] + 80 }
  return {
    from, to,
    async height() {
      await wait(SETTLES)
      const box = await boxIn(visitor, await visitor.page.screenshot({ clip: around }), 'ink')
      return box && heightOf(box)
    },
  }
}

const isNear = (value: number | null, wanted: number) => value !== null && Math.abs(value - wanted) < 12

export const sketching: BrowserStep[] = [
  {
    name: 'a wall is drawn on the plan, then taken back', on: ['ipad', 'laptop'], sharpness: 0, limit: 60,
    async run(visitor) {
      const { from, to, height } = await prepare(visitor)
      must(await height() === null, 'the free place beside the villa is not empty')
      const undo = visitor.page.getByRole('banner').getByRole('button', { name: 'Annuler' })
      if (visitor.device === 'ipad') {
        await fingers(visitor).drag([from], [[from[0], from[1] + 40]])
        must(await undo.isDisabled(), 'a finger that moves the plan draws on it')
      }
      await tip(visitor).drag(from, to)
      await pressButton(visitor, 'Terminer')
      const drawn = await height()
      must(isNear(drawn, to[1] - from[1]), `the wall is ${drawn?.toFixed(0) ?? 'not'} drawn where the hand went, over ${(to[1] - from[1]).toFixed(0)} points of the screen`)
      await press(visitor, undo, 'The button « Annuler »')
      await until(height, (now) => now === null, () => 'after « Annuler » the wall is still there', 3000)
      must(await undo.isDisabled(), 'one wall is more than one step to undo')
    },
  },
  {
    name: 'a typed length wins over the hand', on: ['ipad', 'laptop'], sharpness: 0, limit: 60,
    async run(visitor) {
      const { from, to, height } = await prepare(visitor)
      await tip(visitor).drag(from, to)
      const before = await height()
      const text = await length(visitor).innerText()
      const metres = Number(/(\d+,\d+)\s*m/.exec(text)?.[1]?.replace(',', '.'))
      must(before !== null && metres > 0, `the length of the wall is not told: « ${text} »`)
      await press(visitor, length(visitor), 'The length of the wall')
      await see(dialog(visitor), 'The figures to type a length')
      await visitor.page.keyboard.type('4,00')
      await visitor.page.keyboard.press('Enter')
      await until(() => length(visitor).innerText(), (now) => now.includes('4,00'), (now) => `after 4,00 was typed, the length is « ${now} »`)
      const after = await height()
      must(isNear(after, (before * 4) / metres), `a wall of 4,00 m is drawn over ${after?.toFixed(0) ?? 0} points of the screen instead of ${((before * 4) / metres).toFixed(0)}`)
    },
  },
]
