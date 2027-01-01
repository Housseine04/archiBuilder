import { dialog, press, see, seeGone } from './app.ts'
import { placeOf, tip, type Spot } from './hands.ts'
import { must } from './step.ts'
import type { Visitor } from './visitor.ts'

/** The screen « Dessin »: its tools, its figures, and the plan under the tip. */

export const board = ({ page }: Visitor) => page.getByRole('application', { name: 'Plan à dessiner' })
/** What the tool in hand will make. */
const choices = ({ page }: Visitor) => page.getByRole('group', { name: /^Choix : / })
/** The figures of what is drawn or chosen. */
export const tracing = ({ page }: Visitor) => page.getByRole('group', { name: 'Tracé en cours' })

const slot = (visitor: Visitor, label: string) => choices(visitor).getByRole('combobox', { name: new RegExp(`^${label}`) })

export async function pick(visitor: Visitor, label: string, option: string) {
  await see(slot(visitor, label), `The choice « ${label} »`)
  await slot(visitor, label).selectOption({ label: option })
}

/** Types on the figures that open, with a keyboard as with the keys of the screen. */
async function figures(visitor: Visitor, text: string) {
  await see(dialog(visitor), 'The figures to type a value')
  await visitor.page.keyboard.type(text)
  await visitor.page.keyboard.press('Enter')
  await seeGone(dialog(visitor), `After ${text} was typed, the window of the figures`)
}

/** A value of the next element, such as the width of a door. */
export async function give(visitor: Visitor, label: string, text: string) {
  await press(visitor, choices(visitor).getByRole('button', { name: new RegExp(`^${label}`) }).first(), `The value « ${label} »`)
  await figures(visitor, text)
}

/** A figure of what was just drawn, such as the length of a wall. */
export async function correct(visitor: Visitor, label: string, text: string) {
  await press(visitor, tracing(visitor).getByRole('button', { name: new RegExp(`^${label}`) }).first(), `The figure « ${label} »`)
  await figures(visitor, text)
}

/** Places of the plan, in metres from a corner of the building. */
export interface Plan {
  tap(x: number, y: number): Promise<void>
  drag(from: Spot, to: Spot): Promise<void>
}

/** Reads the scale bar, as on paper. `corner` is where the corner of the building stands, in parts of the plan from its bottom left. */
export async function planFrom(visitor: Visitor, corner: Spot): Promise<Plan> {
  // When a panel just closed, the plan takes its new width with the next picture.
  await visitor.page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  const { x, y, width, height } = await placeOf(board(visitor), 'The plan to draw on')
  const bar = visitor.page.getByRole('img', { name: /^Échelle/ })
  const length = Number(/([\d,]+) m$/.exec(await bar.getAttribute('aria-label') ?? '')?.[1]?.replace(',', '.'))
  const scale = await bar.evaluate((one) => Number.parseFloat((one.lastElementChild as HTMLElement).style.width)) / length
  must(scale > 0, 'the scale bar says nothing')
  const spot = ([mx, my]: Spot): Spot => [x + width * corner[0] + mx * scale, y + height * (1 - corner[1]) - my * scale]
  const hand = tip(visitor)
  return {
    tap: (mx, my) => hand.tap(spot([mx, my])),
    drag: (from, to) => hand.drag(spot(from), spot(to)),
  }
}

export const undo = ({ page }: Visitor) => page.getByRole('banner').getByRole('button', { name: 'Annuler' })
export const redo = ({ page }: Visitor) => page.getByRole('banner').getByRole('button', { name: 'Rétablir' })
export const goTo = (visitor: Visitor, screen: 'Feuilles' | 'Dessin' | 'Maquette' | 'Visite' | 'Plans') =>
  press(visitor, visitor.page.getByRole('navigation', { name: 'Écrans' }).getByRole('button', { name: screen }), `The screen « ${screen} »`)
export const drawnOn = (visitor: Visitor, storey: string) =>
  press(visitor, visitor.page.getByRole('navigation', { name: 'Étages' }).getByRole('button', { name: storey, exact: true }), `The storey « ${storey} »`)
