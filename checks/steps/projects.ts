import { button, dialog, needs, open, openMenu, press, pressButton, see, seeGone, type, valueOf } from '../app.ts'
import { must, Skipped, type BrowserStep } from '../step.ts'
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
    name: 'the main address asks to sign in first, and shows no building', on: ['ipad', 'phone'], sharpness: 0, limit: 60, isStranger: true,
    async run(visitor) {
      const { page, address } = visitor
      const me = await fetch(new URL('/api/me', address)).then((answer) => answer.json()).catch(() => null) as { isSignedIn?: boolean; hasExamples?: boolean } | null
      if (typeof me?.isSignedIn !== 'boolean') throw new Skipped('this copy has no accounts')
      if (me.hasExamples) throw new Skipped('this is the test address, which opens with the examples')
      await page.goto(address.href)
      await see(page.getByRole('heading', { name: 'Vos projets en ligne' }), 'The page to sign in')
      await see(button(visitor, 'Se connecter').or(button(visitor, "J'ai un code d'invitation")), 'The way to sign in')
      must(!(await page.getByText(/exemple/i).first().isVisible()), 'an invented building is shown')
    },
  },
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
  {
    name: 'a height typed in centimetres is asked about, and the answers wait when the form is left', on: ['ipad', 'laptop'], sharpness: 0, limit: 60,
    async run(visitor) {
      const { page } = visitor
      await open(visitor)
      await openProjects(visitor)
      await pressButton(visitor, 'Nouveau projet')
      await press(visitor, page.getByRole('textbox', { name: 'Nom du projet' }), 'The field « Nom du projet »')
      await page.keyboard.type(NAME)
      await pressButton(visitor, 'Continuer')
      await type(visitor, page.getByRole('textbox', { name: 'Étages', exact: true }), 'The field « Étages »', '2')
      await pressButton(visitor, 'La même partout')
      const height = page.getByRole('textbox', { name: 'Hauteur de chaque étage' })
      await press(visitor, height, 'The height of the storeys')
      await page.keyboard.type('320')
      // Without Enter: the next step does not come before the answer.
      await pressButton(visitor, 'Continuer')
      await press(visitor, page.getByRole('alert').getByRole('button', { name: '3,20' }), 'The proposal « 3,20 m »')
      await valueOf(height, 'The height of the storeys', '3,20')
      // « Annuler » is also the name of the step back, in the project behind.
      await press(visitor, page.locator('.new-project').getByRole('button', { name: 'Annuler' }), 'The button « Annuler » of the form')
      await pressButton(visitor, 'Nouveau projet')
      await valueOf(page.getByRole('textbox', { name: 'Nom du projet' }), 'The form that is opened again', NAME)
    },
  },
  {
    name: 'what the device cannot keep is said on every screen, and kept as soon as it can', on: ['ipad', 'phone'], sharpness: 0, limit: 60,
    async run(visitor) {
      const { page } = visitor
      await start(visitor)
      // As when no space is left: the browser says it once a change is about to be kept.
      await page.evaluate(() => {
        const { commit } = IDBTransaction.prototype
        addEventListener('space', () => { IDBTransaction.prototype.commit = commit })
        IDBTransaction.prototype.commit = function () {
          if (this.mode === 'readonly') commit.call(this)
          else this.abort()
        }
      })
      await openMenu(visitor)
      await pressButton(visitor, 'Renommer')
      await type(visitor, dialog(visitor).getByRole('textbox'), 'The field of the name', 'Autre maison')
      const words = page.getByText("Cet appareil n'a pas pu garder vos derniers changements")
      await see(words, 'The warning in the project')
      await openProjects(visitor)
      await see(page.locator('.projects').getByText("Cet appareil n'a pas pu garder vos derniers changements"), 'The warning in the list')
      await page.evaluate(() => dispatchEvent(new Event('space')))
      await seeGone(words, 'The warning, although there is space again')
      await page.reload()
      await see(page.getByText('Autre maison'), 'After the page is opened again, the new name')
    },
  },
]
