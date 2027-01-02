import { MAP_HOSTS } from '../../src/around/disclose.ts'
import { button, dialog, fileFrom, open, openDrawing, panel, picture, press, pressButton, see, seeGone } from '../app.ts'
import { openPanel } from '../house.ts'
import { must, until, Wrong, type BrowserStep } from '../step.ts'
import type { Visitor } from '../visitor.ts'
import { inTown } from './site.ts'

/** The maps of one place, on a slow line. */
const ARRIVAL = 120_000
/** The 3D view of several hundred neighbours, drawn without a graphics card. */
const PICTURE = 90_000

const inDialog = (visitor: Visitor, name: string) => dialog(visitor).getByRole('button', { name, exact: true })
const refusal = (visitor: Visitor) => dialog(visitor).getByRole('alert')
const search = (visitor: Visitor) => press(visitor, inDialog(visitor, 'Chercher les alentours'), '« Chercher les alentours »')

async function choosePlace(visitor: Visitor) {
  await open(visitor)
  await openPanel(visitor, 'Alentours')
  await pressButton(visitor, 'Choisir le lieu')
  await see(dialog(visitor), 'The window « Où se trouve le bâtiment ? »')
}

async function byCoordinates(visitor: Visitor, figures: string) {
  await choosePlace(visitor)
  await press(visitor, inDialog(visitor, 'Coordonnées'), '« Coordonnées »')
  // Both figures pasted in one field, as from a map.
  await dialog(visitor).getByRole('textbox', { name: 'Latitude' }).fill(figures)
}

interface Expected {
  /** Above the sea, in metres: between which heights the ground under the building must be. */
  relief: readonly [low: number, high: number]
  neighbours: number
  credits: readonly string[]
}

/** After « Chercher les alentours »: what came, with a level 0,00 and a height for what the maps do not say, so that the 3D view shows it. */
async function arrived(visitor: Visitor, { relief, neighbours, credits }: Expected): Promise<string> {
  const { page } = visitor
  await until(async () => (await refusal(visitor).isVisible()) || !(await dialog(visitor).isVisible()), Boolean, () => 'the maps are still awaited', ARRIVAL)
  if (await refusal(visitor).isVisible()) throw new Wrong(`the maps did not come: « ${(await refusal(visitor).innerText()).trim()} »`)
  const words = async () => (await panel(visitor).innerText()).replace(/\s+/g, ' ')
  const [, low, high] = /le relief de la carte va de (−?[\d,]+) à (−?[\d,]+) m/.exec(await words())?.map((text) => Number(text.replace(',', '.').replace('−', '-'))) ?? []
  must(low !== undefined && high !== undefined && low >= relief[0] && high <= relief[1], `the relief under the building goes from ${low} to ${high} m, and this place is between ${relief[0]} and ${relief[1]} m above the sea`)

  const hide = panel(visitor).getByRole('button', { name: /^L(e|es) masquer$/ })
  if (await hide.isVisible()) await press(visitor, hide, '« Les masquer »')
  for (const [name, text] of [['Au-dessus du terrain', '0,15'], ["Hauteur d'un étage", '3'], ['Hauteur des autres voisins', '12'], ['Hauteur des arbres', '8']] as const) {
    const field = panel(visitor).getByRole('textbox', { name, exact: true })
    if (!(await field.isVisible())) continue
    await press(visitor, field, `The field « ${name} »`)
    await page.keyboard.type(text)
    await page.keyboard.press('Enter')
  }
  await see(panel(visitor).getByRole('heading', { name: 'Voisins' }), 'The neighbours by the kind of their height', PICTURE)
  const counted = (await panel(visitor).locator('.around-legend .figure').allInnerTexts()).reduce((sum, text) => sum + Number(text), 0)
  must(counted >= neighbours, `${counted} neighbours came, and this square has more than ${neighbours}`)

  // Over the picture: the list of the sources, which names them too, is still closed.
  for (const credit of credits) await see(page.getByRole('link', { name: credit }), `The credit « ${credit} » over the 3D view`, PICTURE)
  await press(visitor, panel(visitor).getByText('Sources', { exact: true }), '« Sources »')
  const unnamed = (text: string) => credits.filter((credit) => !text.includes(credit))
  await until(words, (text) => unnamed(text).length === 0, (text) => `the sources do not name « ${unnamed(text).join(' », « ')} »`)
  return `${counted} neighbours, ground from ${low} to ${high} m`
}

const WORLD = ["© les contributeurs d'OpenStreetMap", 'Overture Maps Foundation', 'Mapterhorn et ses sources']

/**
 * The real map services, for two well-known public squares that have nothing to do with a project. Started by hand, with --maps and a few
 * times at most: each place is some twenty requests to services that are free for everybody.
 */
export const realMaps: BrowserStep[] = [
  {
    name: 'real maps: a square of Brussels, by its address, comes with volumes, streets, trees, relief and credits', on: ['ipad'], sharpness: 0.2, limit: 300, asksMaps: true,
    async run(visitor) {
      await choosePlace(visitor)
      for (const [name, text] of [['Rue', 'Grand-Place'], ['Numéro', '1'], ['Code postal', '1000']] as const) await dialog(visitor).getByRole('textbox', { name, exact: true }).fill(text)
      await press(visitor, inDialog(visitor, 'Chercher'), '« Chercher »')
      await see(dialog(visitor).getByText('50,84717 ; 4,35201'), 'The place of the address in the register')
      await search(visitor)
      const found = await arrived(visitor, { relief: [12, 30], neighbours: 500, credits: ['UrbIS © Paradigm', ...WORLD] })
      const trees = /(\d+) arbres?/.exec((await panel(visitor).innerText()).replace(/\s+/g, ' '))?.[1]
      must(Number(trees) > 20, `${trees ?? 'no'} trees came from the map of Brussels`)
      const isSolid = (await panel(visitor).innerText()).includes('Bâtiments en 3D')
      return `${found}, ${trees} trees, ${isSolid ? 'the real volumes of Brussels' : 'simple volumes: nobody is signed in'}`
    },
  },
  {
    name: 'real maps: a square abroad, by its coordinates', on: ['ipad'], sharpness: 0.2, limit: 300, asksMaps: true,
    async run(visitor) {
      // Piazza del Campo, in Siena.
      await byCoordinates(visitor, '43,31836 ; 11,33163')
      await search(visitor)
      return arrived(visitor, { relief: [300, 340], neighbours: 100, credits: WORLD })
    },
  },
]

const SVG_PATIENCE = 60_000

/** What a drawing of « Plans » prints, read in its SVG file. */
async function printedOn(visitor: Visitor, name: string): Promise<string> {
  await openDrawing(visitor, name)
  const { content } = await fileFrom(visitor, () => pressButton(visitor, 'SVG'), SVG_PATIENCE)
  return content.toString('utf8').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
}

/** In the invented town of checks/town.ts, whose ground rises to the north: no map service is asked. */
export const oneGround: BrowserStep[] = [
  {
    name: 'a plot without heights has the ground of the maps in the 3D view, in a section and in a façade, and each says so', on: ['ipad', 'laptop'], sharpness: 0.2, limit: 150,
    async run(visitor) {
      // 40 m by 36 m around the villa, as the architect draws the limits of a plot before any height is known.
      await inTown(visitor, { ground: { outline: { points: [[-12, -12], [28, -12], [28, 24], [-12, 24]] }, marks: [], digs: [] } })
      await see(visitor.page.getByText("Sol montré d'après la carte"), 'Under the 3D view, the words that say where the ground comes from', PICTURE)
      await pressButton(visitor, 'Plans')
      for (const name of ['Coupe AA', 'Façade sud']) {
        const FROM_MAP = "Sol tracé d'après la carte"
        await until(() => printedOn(visitor, name), (text) => text.includes(FROM_MAP), () => `« ${name} » does not print « ${FROM_MAP} »`, SVG_PATIENCE)
      }
      return 'the same relief under the maquette and on paper'
    },
  },
]

/** Nothing is asked here: the browser itself refuses every request to a map, as a service that is down does. */
export const mapsDown: BrowserStep[] = [
  {
    name: 'a map service that does not answer leaves the building as it is, and says what to do', on: ['ipad', 'laptop', 'phone'], sharpness: 0.2, limit: 90, asksMaps: true,
    async run(visitor) {
      await visitor.page.context().route((url) => MAP_HOSTS.some((host) => url.origin === host), (route) => route.abort())
      await byCoordinates(visitor, '50,84673 ; 4,35247')
      await search(visitor)
      await see(refusal(visitor).getByText(/ne répond pas\. Vérifiez la connexion et réessayez\./), 'The sentence that says which service is silent and what to do')
      const said = (await refusal(visitor).innerText()).trim()
      must(await inDialog(visitor, 'Chercher les alentours').isEnabled(), 'after a service was silent, the maps cannot be asked again')
      await press(visitor, inDialog(visitor, 'Annuler'), '« Annuler »')
      await seeGone(dialog(visitor), 'The window of the place')
      await see(button(visitor, 'Choisir le lieu'), 'The panel as it was, without surroundings')
      if (visitor.device !== 'phone') await see(picture(visitor), 'The building')
      return `« ${said} »`
    },
  },
]
