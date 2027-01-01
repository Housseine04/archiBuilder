import { button, dialog, needs, open, openMenu, press, pressButton, see, seeGone } from '../app.ts'
import { must, type BrowserStep } from '../step.ts'
import type { Visitor } from '../visitor.ts'

const NAME = 'Maison inventée'

const own = ({ page }: Visitor) => page.getByRole('list', { name: 'Mes projets' })

async function openProjects(visitor: Visitor) {
  await openMenu(visitor)
  const all = button(visitor, 'Tous les projets')
  await needs(all, 'a screen « Projets »')
  await press(visitor, all, '« Tous les projets »')
  await see(visitor.page.getByRole('heading', { name: 'Projets', exact: true }), 'The screen « Projets »')
}

/** Every figure that the form holds before the architect gave one. */
const figuresIn = ({ page }: Visitor) => page.locator('form').evaluate((form) => {
  const nameOf = (field: Element) => field.getAttribute('aria-label') ?? field.closest('label')?.innerText.split('\n')[0] ?? field.id
  const fields = [...form.querySelectorAll('input')].flatMap((field) => (/\d/.test(`${field.value}${field.placeholder}`) ? [`${nameOf(field)} : ${field.value || field.placeholder}`] : []))
  const lists = [...form.querySelectorAll('select')].flatMap((list) => list.selectedOptions[0]?.text.match(/\d/) ? [`${nameOf(list)} : ${list.selectedOptions[0].text}`] : [])
  const pressed = [...form.querySelectorAll<HTMLElement>('[aria-pressed="true"], [aria-checked="true"]')].flatMap((one) => (/\d/.test(one.innerText) ? [one.innerText] : []))
  return [...fields, ...lists, ...pressed]
})

async function start(visitor: Visitor) {
  await open(visitor)
  await openProjects(visitor)
  await pressButton(visitor, 'Nouveau projet')
  const steps = visitor.page.getByRole('navigation', { name: 'Étapes' }).getByRole('button')
  await see(steps, 'The form of a new project')
  for (const step of (await steps.all()).reverse()) {
    await press(visitor, step, 'A step of the form')
    const figures = await figuresIn(visitor)
    must(figures.length === 0, `the form of a new project already contains values that nobody gave: ${figures.join(', ')}`)
  }
  await press(visitor, visitor.page.getByRole('textbox', { name: 'Nom du projet' }), 'The field « Nom du projet »')
  await visitor.page.keyboard.type(NAME)
  await pressButton(visitor, 'Créer maintenant')
  await see(visitor.page.getByRole('banner').getByText(NAME), 'The new project')
}

export const projects: BrowserStep[] = [
  {
    name: 'a new project starts from its name alone, and is kept', on: ['ipad', 'laptop', 'phone'], sharpness: 0, limit: 60,
    async run(visitor) {
      await start(visitor)
      await visitor.page.reload()
      await see(visitor.page.getByRole('banner').getByText(NAME), 'After the page is opened again, the new project')
    },
  },
  {
    name: 'a deleted project can be taken back', on: ['ipad', 'phone'], sharpness: 0, limit: 60,
    async run(visitor) {
      await start(visitor)
      await openProjects(visitor)
      await press(visitor, button(visitor, `Actions sur ${NAME}`), 'The menu of the project')
      await pressButton(visitor, 'Supprimer')
      await press(visitor, dialog(visitor).getByRole('button', { name: 'Supprimer' }), 'The button « Supprimer » of the window')
      await seeGone(own(visitor).getByText(NAME), 'The deleted project')
      await press(visitor, visitor.page.getByText('Supprimés récemment'), '« Supprimés récemment »')
      await pressButton(visitor, 'Reprendre')
      await see(own(visitor).getByText(NAME), 'The project that was taken back')
    },
  },
]
