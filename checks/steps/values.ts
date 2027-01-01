import { button, field, open, openExample, openMenu, panel, press, pressButton, see, shown, type, valueOf } from '../app.ts'
import { undo } from '../board.ts'
import { answerWith } from '../house.ts'
import { until, type BrowserStep } from '../step.ts'

const DOORS = 'Hauteur des portes'

export const values: BrowserStep[] = [
  {
    name: 'a shared value is changed, undone, and kept after the page is opened again', on: ['ipad', 'laptop', 'phone'], sharpness: 0, limit: 60,
    async run(visitor) {
      await open(visitor)
      await pressButton(visitor, 'Valeurs')
      const doors = field(visitor, DOORS)
      await valueOf(doors, 'The height of the doors', '2,10')
      await type(visitor, doors, 'The height of the doors', '2,25')
      await pressButton(visitor, 'Annuler')
      await valueOf(doors, 'After « Annuler », the height of the doors', '2,10')
      await pressButton(visitor, 'Rétablir')
      await valueOf(doors, 'After « Rétablir », the height of the doors', '2,25')

      await visitor.page.reload()
      await shown(visitor)
      await pressButton(visitor, 'Valeurs')
      await valueOf(doors, 'After the page is opened again, the height of the doors', '2,25')

      await openMenu(visitor)
      await pressButton(visitor, "Revenir à l'exemple d'origine")
      await pressButton(visitor, 'Tout effacer')
      await valueOf(doors, 'In the example put back as it was, the height of the doors', '2,10')
    },
  },
  {
    name: 'a value that cannot be built is refused, in French, beside its field', on: ['ipad', 'laptop', 'phone'], sharpness: 0, limit: 40,
    async run(visitor) {
      await open(visitor)
      await pressButton(visitor, 'Valeurs')
      await type(visitor, field(visitor, DOORS), 'The height of the doors', '-2')
      await see(panel(visitor).getByRole('alert'), 'The reason why doors of -2 m are refused')
      const reason = await panel(visitor).getByRole('alert').innerText()
      await until(() => button(visitor, 'Annuler').isDisabled(), Boolean, () => 'the height that was refused is in the project all the same', 2000)
      return `« ${reason} »`
    },
  },
  {
    name: 'the questions of the incomplete example are answered', on: ['ipad', 'laptop', 'phone'], sharpness: 0, limit: 50,
    async run(visitor) {
      await open(visitor)
      await openExample(visitor, 'incomplete')
      await pressButton(visitor, 'Questions, 3 à répondre')
      await pressButton(visitor, 'Répondre une à une')
      const title = (text: string | RegExp) => panel(visitor).getByRole('heading', { name: text })
      await see(title('Hauteur du niveau « Toiture »'), 'The question about the level of the roof')
      await press(visitor, panel(visitor).getByRole('radio', { name: /^9,40 m/ }), 'The value « 9,40 m », which was found')
      await pressButton(visitor, 'Retenir 9,40 m')
      await see(title(/^Épaisseur de la couche « Ossature et gaines »/), 'The next question, about the thickness of a layer')
      await see(button(visitor, 'Questions, 2 à répondre'), 'The count of two questions')
      await answerWith(visitor, '0,20')
      await see(button(visitor, 'Questions, 1 à répondre'), 'The count of one question')
      await press(visitor, undo(visitor), 'The button « Annuler »')
      await see(button(visitor, 'Questions, 2 à répondre'), 'After « Annuler », the question')
    },
  },
]
