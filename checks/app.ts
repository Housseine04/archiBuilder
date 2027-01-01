import { readFile } from 'node:fs/promises'
import type { Locator } from '@playwright/test'
import { Skipped, until, Wrong } from './step.ts'
import type { Visitor } from './visitor.ts'

/** Finds what is on the screen by the names that an architect reads, and touches it. */

const PATIENCE = 15_000
/** A 3D view of this size takes seconds without a graphics card. */
const PICTURE_PATIENCE = 40_000

export const EXAMPLE = { villa: "Projet d'exemple", incomplete: 'Exemple incomplet' } as const

const isSeen = (what: Locator) => what.first().isVisible()

export async function see(what: Locator, words: string, patience = PATIENCE) {
  await until(() => isSeen(what), Boolean, () => `${words} does not appear`, patience)
}

export async function seeGone(what: Locator, words: string, patience = PATIENCE) {
  await until(() => isSeen(what), (seen) => !seen, () => `${words} is still there`, patience)
}

export const button = ({ page }: Visitor, name: string | RegExp) => page.getByRole('button', { name, exact: true })
export const panel = ({ page }: Visitor) => page.getByRole('complementary')
export const dialog = ({ page }: Visitor) => page.getByRole('dialog')
export const picture = ({ page }: Visitor) => page.getByLabel(/^(Maquette|Visite) du bâtiment$/)
export const field = (visitor: Visitor, name: string) => panel(visitor).getByRole('textbox', { name, exact: true })

/** With a finger where the screen has touch, else with the mouse. */
export async function press({ device }: Visitor, what: Locator, words: string) {
  await see(what, words)
  const reason = await (device === 'laptop' ? what.click({ timeout: PATIENCE }) : what.tap({ timeout: PATIENCE })).then(() => null, (error: Error) => error.message)
  if (reason !== null) throw new Wrong(`${words} cannot be pressed: ${/(.*(?:intercepts pointer events|not enabled|not stable|outside of the viewport))/.exec(reason)?.[1]?.trim() ?? reason.split('\n')[0]}`)
}

export const pressButton = (visitor: Visitor, name: string) => press(visitor, button(visitor, name), `The button « ${name} »`)

/** As one does by hand: touch the field, type, and confirm. */
export async function type(visitor: Visitor, what: Locator, words: string, text: string) {
  await press(visitor, what, words)
  await visitor.page.keyboard.type(text)
  await visitor.page.keyboard.press('Enter')
}

export const valueOf = (what: Locator, words: string, wanted: string) =>
  until(() => what.inputValue({ timeout: PATIENCE }), (value) => value === wanted, (value) => `${words} says « ${value} » instead of « ${wanted} »`)

/** A feature is known by the name that it has on the screen. */
export async function needs(what: Locator, feature: string) {
  if (!(await isSeen(what))) throw new Skipped(`this version does not have ${feature} yet`)
}

/** Opens the address as a new visitor, up to the villa. */
export async function open(visitor: Visitor) {
  await visitor.page.goto(visitor.address.href)
  // A later version opens the list of projects first.
  const examples = visitor.page.getByRole('list', { name: 'Exemples' })
  await see(examples.or(button(visitor, 'Plans')), 'The app', PICTURE_PATIENCE)
  if (await isSeen(examples)) await openExample(visitor, 'villa')
  await shown(visitor)
}

/** Waits for the building, or for the words that say that this device cannot show it. */
export async function shown(visitor: Visitor) {
  const { page } = visitor
  await see(picture(visitor), 'The place of the 3D view', PICTURE_PATIENCE)
  await seeGone(page.getByText('Chargement de la maquette'), '« Chargement de la maquette »', PICTURE_PATIENCE)
}

/** From the menu of the project, or from the list of projects in a later version. */
export async function openExample(visitor: Visitor, example: keyof typeof EXAMPLE) {
  const { page } = visitor
  const name = EXAMPLE[example]
  const examples = page.getByRole('list', { name: 'Exemples' })
  if (!(await isSeen(examples))) {
    await openMenu(visitor)
    const all = button(visitor, 'Tous les projets')
    if (!(await isSeen(all))) return pressButton(visitor, name)
    await press(visitor, all, '« Tous les projets »')
  }
  await press(visitor, examples.getByRole('button', { name: new RegExp(`^${name}`) }), `The example « ${name} »`)
}

/** The name of the project at the top left opens its menu. */
export const openMenu = (visitor: Visitor) => press(visitor, visitor.page.getByRole('banner').getByRole('button').first(), 'The name of the project')

/** On a phone the list of drawings covers the sheet. */
export async function openDrawing(visitor: Visitor, name: string) {
  const back = button(visitor, 'Tous les dessins')
  if (await isSeen(back)) await press(visitor, back, '« Tous les dessins »')
  await press(visitor, visitor.page.getByRole('navigation', { name: 'Dessins' }).getByRole('button', { name }), `The drawing « ${name} »`)
  await see(visitor.page.getByRole('img', { name, exact: true }), `The sheet « ${name} »`)
}

/** What arrives in the folder of downloads after a touch. */
export async function fileFrom(visitor: Visitor, act: () => Promise<void>, patience = PICTURE_PATIENCE): Promise<{ name: string; content: Buffer }> {
  const coming = visitor.page.waitForEvent('download', { timeout: patience }).catch(() => null)
  await act()
  const download = await coming
  if (!download) throw new Wrong(`no file arrives after ${patience / 1000} s${await isSeen(dialog(visitor)) ? `: the window says « ${(await dialog(visitor).innerText()).replace(/\s+/g, ' ')} »` : ''}`)
  return { name: download.suggestedFilename(), content: await readFile(await download.path()) }
}
