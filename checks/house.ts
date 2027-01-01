import { button, needs, panel, press, pressButton, see } from './app.ts'
import { board, give } from './board.ts'
import { must } from './step.ts'
import type { Visitor } from './visitor.ts'

/** What an architect does in every project: answers at the start, fills a field, opens a panel, reads the list of rooms. */

export interface Start {
  name: string
  /** With the ground floor. */
  storeys: string
  cellars?: string
  /** One height for all of them, or one for each storey by its name. */
  heights: string | Record<string, string>
  thicknesses: Record<string, string>
  format: string
}

export async function fill(visitor: Visitor, label: string, text: string) {
  const field = visitor.page.getByRole('textbox', { name: label, exact: true })
  await press(visitor, field, `The field « ${label} »`)
  await visitor.page.keyboard.type(text)
  await visitor.page.keyboard.press('Enter')
}

/** Everything that the architect knows at the start. He says nothing of the place and of the north. */
export async function startProject(visitor: Visitor, { name, storeys, cellars, heights, thicknesses, format }: Start) {
  const { page } = visitor
  await page.goto(visitor.address.href)
  await see(button(visitor, 'Nouveau projet').or(button(visitor, 'Plans')), 'The app')
  await needs(button(visitor, 'Nouveau projet'), 'a list of projects')
  await pressButton(visitor, 'Nouveau projet')
  await press(visitor, page.getByRole('textbox', { name: 'Nom du projet' }), 'The field « Nom du projet »')
  await page.keyboard.type(name)
  await pressButton(visitor, 'Continuer')
  await fill(visitor, 'Étages', storeys)
  if (cellars) await fill(visitor, 'Sous-sols', cellars)
  await pressButton(visitor, typeof heights === 'string' ? 'La même partout' : 'Par étage')
  for (const [storey, height] of Object.entries(typeof heights === 'string' ? { 'chaque étage': heights } : heights)) await fill(visitor, `Hauteur de ${storey}`, height)
  await pressButton(visitor, 'Continuer')
  for (const [assembly, thickness] of Object.entries(thicknesses)) await fill(visitor, assembly, thickness)
  await pressButton(visitor, 'Continuer')
  await pressButton(visitor, format)
  for (const kind of ['plans', 'coupes', 'façades']) await page.getByLabel(`Échelle des ${kind}`).selectOption('1:50')
  await fill(visitor, 'Hauteur de coupe des plans', '1,20')
  for (const [label, text] of [['Projet', name], ['Client', 'Madame Exemple'], ['Auteur', 'Atelier Exemple']] as const) await fill(visitor, label, text)
  await pressButton(visitor, 'Aux faces finies')
  await pressButton(visitor, 'Créer maintenant')
  await see(board(visitor), 'The plan of the new project')
}

/** A choice stays as it was for the last element. */
export async function check(visitor: Visitor, name: string, isOn: boolean) {
  const choice = visitor.page.getByRole('switch', { name })
  await see(choice, `The choice « ${name} »`)
  if ((await choice.getAttribute('aria-checked') === 'true') !== isOn) await press(visitor, choice, `The choice « ${name} »`)
}

export async function openings(visitor: Visitor, kind: 'Porte' | 'Fenêtre', [width, height, sill]: readonly [string, string, string], places: () => Promise<void>) {
  await pressButton(visitor, 'Ouverture')
  await pressButton(visitor, kind)
  await give(visitor, 'Largeur', width)
  await give(visitor, 'Hauteur', height)
  await give(visitor, kind === 'Porte' ? 'Seuil' : 'Allège', sill)
  await places()
}

/** With the tool « Pièce » in hand. */
export const usualName = (visitor: Visitor, name: string) =>
  press(visitor, visitor.page.getByRole('group', { name: 'Noms usuels' }).getByRole('button', { name, exact: true }), `The name « ${name} »`)

export async function openPanel(visitor: Visitor, name: string) {
  const rail = visitor.page.getByRole('navigation', { name: 'Panneaux' }).getByRole('button', { name })
  if (await rail.getAttribute('aria-expanded') === 'false') await press(visitor, rail, `The panel « ${name} »`)
}
export const closePanel = (visitor: Visitor) => pressButton(visitor, 'Fermer le panneau')

/** Answers the question on the screen with a value that the app does not offer, in metres. */
export async function answerWith(visitor: Visitor, value: string) {
  const other = panel(visitor).getByRole('button', { name: 'Une autre valeur' })
  if (await other.isVisible()) await press(visitor, other, '« Une autre valeur »')
  await see(panel(visitor).getByRole('group', { name: 'Votre valeur' }), 'The figures to type an answer')
  await visitor.page.keyboard.type(value)
  await pressButton(visitor, `Retenir ${value} m`)
}

/** The list of the rooms says what the hand calculation says. */
export async function areasAreRight(visitor: Visitor, areas: ReadonlyArray<readonly [name: string, area: string]>, when: string) {
  await openPanel(visitor, 'Tableaux')
  for (const [name, area] of areas) {
    const room = panel(visitor).getByRole('button', { name: new RegExp(`^${name}`) })
    await see(room, `${when}, the room « ${name} » in the list`)
    const text = (await room.innerText()).replace(/\s+/g, ' ')
    must(text.includes(area), `${when}, the list says « ${text} » and the hand calculation ${area}`)
  }
  await closePanel(visitor)
}
