import { dialog, needs, open, panel, picture, press, pressButton, see } from '../app.ts'
import { board, goTo } from '../board.ts'
import { placeOf } from '../hands.ts'
import { must, type BrowserStep } from '../step.ts'
import type { Visitor } from '../visitor.ts'

/** Half of the screen of an iPad, and a laptop or an iPad whose screen is half taken by a keyboard. */
const HALF = { width: 678, height: 1024 }
const LOW = { width: 1366, height: 500 }

const openPanel = (visitor: Visitor, name: string) =>
  press(visitor, visitor.page.getByRole('navigation', { name: 'Panneaux' }).getByRole('button', { name }), `The button « ${name} »`)

export const windows: BrowserStep[] = [
  {
    name: 'on half a screen a panel opens under the building and under the plan', on: ['ipad'], sharpness: 0, limit: 60,
    async run(visitor) {
      await visitor.page.setViewportSize(HALF)
      await open(visitor)
      for (const [screen, what] of [['Maquette', picture(visitor)], ['Dessin', board(visitor)]] as const) {
        await goTo(visitor, screen)
        await openPanel(visitor, 'Étages')
        await see(panel(visitor), 'The panel of the storeys')
        const [left, below] = [await placeOf(what, `The place of « ${screen} »`), await placeOf(panel(visitor), 'The panel')]
        must(left.width > HALF.width * 0.95, `« ${screen} » keeps ${Math.round(left.width)} of the ${HALF.width} pixels beside a panel`)
        must(below.y > HALF.height * 0.3, `the panel covers « ${screen} »`)
        await openPanel(visitor, 'Étages')
      }
    },
  },
  {
    name: 'in a low window the settings of the project can still be kept', on: ['laptop'], sharpness: 0, limit: 40,
    async run(visitor) {
      await visitor.page.setViewportSize(LOW)
      await open(visitor)
      await pressButton(visitor, 'Plans')
      const settings = visitor.page.getByRole('button', { name: 'Réglages du projet' }).first()
      await needs(settings, 'one window for the settings of a project')
      await press(visitor, settings, '« Réglages du projet »')
      for (const name of ['Annuler', 'Enregistrer']) {
        const { y, height } = await placeOf(dialog(visitor).getByRole('button', { name, exact: true }), `The button « ${name} »`)
        must(y + height <= LOW.height, `« ${name} » stands ${Math.round(y + height - LOW.height)} pixels under the edge of the window`)
      }
    },
  },
]
