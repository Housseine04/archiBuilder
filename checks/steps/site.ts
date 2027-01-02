import { BESIDE, EDGE, FOOT } from '../../src/app/draft/constants.ts'
import { SITE_LOOK } from '../../src/app/around/constants.ts'
import { button, dialog, fileFrom, open, openMenu, panel, press, pressButton, see, seeGone, type, valueOf } from '../app.ts'
import { fingers, placeOf, point, tip, type Spot } from '../hands.ts'
import { openPanel } from '../house.ts'
import { must, until, wait, type BrowserStep } from '../step.ts'
import { TOWN, TOWN_FILE } from '../town.ts'
import { visit, type Visitor } from '../visitor.ts'

const NAME = 'Villa au bourg'
const given = (value: number) => ({ status: 'confirmed', value, origin: { kind: 'architect' } })
const unknown = { status: 'unknown' }

/**
 * The villa in the invented town. Its copy is opened with the place written in it, as after « Chercher les alentours », and the maps are
 * put where the app keeps them on this device: nothing is asked from a map service. The villa is 14,90 m wide, with its middle on the
 * middle of the maps and north up. `more` is what the architect has said besides, in the settings of the project.
 */
export async function inTown(visitor: Visitor, more: Record<string, unknown> = {}) {
  const { page } = visitor
  await open(visitor)
  await openMenu(visitor)
  const { content } = await fileFrom(visitor, () => press(visitor, page.getByRole('button', { name: /^Enregistrer une copie/ }), '« Enregistrer une copie »'))
  const copy = JSON.parse(content.toString('utf8').split('\n')[0]!) as { project: { name: string; settings: Record<string, unknown> } }
  copy.project.name = NAME
  Object.assign(copy.project.settings, {
    north: given(90),
    around: {
      extract: TOWN.id, at: [-7, -4.5], zero: given(30), heights: { storey: unknown, building: unknown, tree: unknown }, corrections: {},
      credits: [{ text: "© les contributeurs d'OpenStreetMap", link: 'https://www.openstreetmap.org/copyright' }],
    },
    ...more,
  })
  await openMenu(visitor)
  await pressButton(visitor, 'Tous les projets')
  await see(button(visitor, 'Ouvrir un fichier'), 'The list of projects')
  await page.getByLabel('Fichier de projet').setInputFiles({ name: 'bourg.archibuilder', mimeType: 'application/octet-stream', buffer: Buffer.from(JSON.stringify(copy)) })
  await see(page.getByRole('banner').getByText(NAME), 'The villa of the town')
  await until(() => page.evaluate(keepMaps, { town: TOWN.id, file: TOWN_FILE }), Boolean, () => 'the project of the town is not kept on this device')
  await openPanel(visitor, 'Alentours')
  const again = panel(visitor).getByRole('button', { name: 'Réessayer' })
  const placing = button(visitor, 'Placer le bâtiment sur le plan du site')
  await see(again.or(placing), 'The surroundings of the villa')
  // The app reads the maps again by itself when the land of a plot arrives: « Réessayer » may be gone before it is touched.
  if (await again.isVisible()) await press(visitor, again, '« Réessayer »').catch(async (error: unknown) => { if (!(await placing.isVisible())) throw error })
  await see(placing, 'The maps of the town')
}

/** Runs in the page. False while the project is not kept yet. */
async function keepMaps({ town, file }: { town: string; file: string }): Promise<boolean> {
  const inside = <T>(name: string, table: string, mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>) => new Promise<T>((resolve, reject) => {
    const opening = indexedDB.open(name)
    opening.onerror = () => reject(opening.error)
    opening.onsuccess = () => {
      const transaction = opening.result.transaction(table, mode)
      const request = work(transaction.objectStore(table))
      transaction.oncomplete = () => resolve(request.result)
      transaction.onerror = () => reject(transaction.error)
      opening.result.close()
    }
  })
  const kept = await inside<Array<{ id: string; project: { settings: { around?: { extract: string } } } | null }>>('archibuilder', 'kept', 'readonly', (store) => store.getAll())
  const project = kept.find((one) => one.project?.settings.around?.extract === town)
  if (!project) return false
  const bytes = Uint8Array.from(atob(file), (letter) => letter.charCodeAt(0))
  await inside('archibuilder-around', 'extracts', 'readwrite', (store) => store.put(bytes.buffer, `${project.id}/${town}`))
  return true
}

/** The plan of the site as it opens, and after « Revenir au bâtiment »: the villa in its middle, with 45 m around it. Places in metres, east and north of the middle of the maps. */
export async function sitePlan(visitor: Visitor): Promise<(place: Spot) => Spot> {
  const { x, y, width, height } = await placeOf(visitor.page.getByRole('application', { name: /^Plan du site/ }), 'The plan of the site')
  const [left, above] = [Math.min(EDGE, width / 10), Math.min(FOOT, height / 10)]
  const right = width > height ? Math.max(left, BESIDE) : left
  const scale = Math.min((width - left - right) / (2 * SITE_LOOK), (height - 2 * above) / (2 * SITE_LOOK))
  // The middle of the villa is 0,025 m north of the middle of the maps.
  return ([east, north]) => [x + (width + left - right) / 2 + east * scale, y + height / 2 - (north - 0.025) * scale]
}

const site = ({ page }: Visitor) => page.getByRole('dialog', { name: 'Plan du site' })
const figure = (visitor: Visitor, name: string) => site(visitor).getByRole('textbox', { name, exact: true })
const inSite = (visitor: Visitor, name: string) => press(visitor, site(visitor).getByRole('button', { name, exact: true }), `« ${name} » on the plan of the site`)
const letGo = (visitor: Visitor) => inSite(visitor, 'Désélectionner')
const give = (visitor: Visitor, name: string, text: string) => type(visitor, figure(visitor, name), `The figure « ${name} »`, text)

/** With a finger where the screen has touch, with the mouse elsewhere. */
async function pull(visitor: Visitor, from: Spot, to: Spot) {
  if (visitor.device === 'laptop') await tip(visitor).drag(from, to)
  else await fingers(visitor).drag([from], [to])
}

async function touch(visitor: Visitor, at: Spot) {
  if (visitor.device === 'laptop') return point(visitor, at)
  await fingers(visitor).down(at)
  await fingers(visitor).up()
  // A second touch at once would be the second half of a double one.
  await wait(400)
}

async function onSite(visitor: Visitor) {
  await inTown(visitor)
  await pressButton(visitor, 'Placer le bâtiment sur le plan du site')
  await see(site(visitor), 'The plan of the site')
  // The plan takes its size with the next picture, which a busy machine draws late: a touch before it would fall elsewhere. Until then its canvas has the 300 × 150 of any new one.
  await until(() => site(visitor).locator('canvas').evaluate(({ width, height }: HTMLCanvasElement) => width !== 300 || height !== 150), Boolean, () => 'the plan of the site has not taken its size')
  return sitePlan(visitor)
}

const DEVICES = ['ipad', 'laptop', 'phone'] as const
const GIVEN = 'Son contour ou sa place viennent de vous'

/** In the town, the workshop stands from 13 to 23 m east and from −4 to 4 m north, the hall with its roof from −6 to 6 m and from 16 to 24 m. */
export const surroundings: BrowserStep[] = [
  {
    name: 'a neighbour is made larger by a corner and by a typed length, and comes back as on the map', on: DEVICES, sharpness: 0.2, limit: 120,
    async run(visitor) {
      const at = await onSite(visitor)
      const undo = site(visitor).getByRole('button', { name: 'Annuler' })
      await touch(visitor, at([18, 0]))
      await valueOf(figure(visitor, 'Hauteur'), 'The height of the workshop', '6,50')
      must(await undo.isDisabled(), 'a touch on a neighbour changed something')

      // Its north-east corner goes 3 m east and 2 m north: the east side is then √(3² + 10²) = 10,44 m long.
      await pull(visitor, at([23, 4]), at([26, 6]))
      await see(site(visitor).getByText(GIVEN), 'The words that say that the outline comes from the architect')
      await touch(visitor, at([24.5, 1]))
      await valueOf(figure(visitor, 'Longueur du côté'), 'The length of the east side', '10,44')
      await give(visitor, 'Longueur du côté', '14')
      await valueOf(figure(visitor, 'Longueur du côté'), 'The length that was typed', '14,00')
      await inSite(visitor, 'Annuler')
      await valueOf(figure(visitor, 'Longueur du côté'), 'The length after one step back', '10,44')
      await inSite(visitor, 'Rétablir')
      await valueOf(figure(visitor, 'Longueur du côté'), 'The length after the step is done again', '14,00')

      await inSite(visitor, 'Comme sur la carte')
      await seeGone(site(visitor).getByText(GIVEN), 'After « Comme sur la carte », what says that the outline comes from the architect')
      await valueOf(figure(visitor, 'Longueur du côté'), 'The east side as on the map', '8,00')

      // With three corners left, a fourth one cannot go: the button says why.
      await touch(visitor, at([23, 4]))
      await inSite(visitor, 'Retirer cet angle')
      await touch(visitor, at([23, -4]))
      await inSite(visitor, 'Retirer cet angle')
      await see(site(visitor).getByText('Contour : il faut au moins 3 angles.'), 'Why the corner of a triangle stays')

      // The hall has the real faces of its roof. They do not follow another outline, and one step back returns them.
      await letGo(visitor)
      await touch(visitor, at([0, 20]))
      await pull(visitor, at([6, 24]), at([9, 27]))
      const lost = site(visitor).getByText('Redessiné, il perd ses vraies faces')
      await see(lost, 'The sentence about the real faces')
      await inSite(visitor, 'Annuler')
      await seeGone(lost, 'After one step back, the sentence about the real faces')
      return 'corner, typed length, undo, redo, as on the map'
    },
  },
  {
    name: 'a building and a tree that the maps do not have are added, changed and removed', on: DEVICES, sharpness: 0.2, limit: 120,
    async run(visitor) {
      const at = await onSite(visitor)
      await touch(visitor, at([18, 0]))
      await give(visitor, 'Hauteur', '9')
      await letGo(visitor)
      await inSite(visitor, 'Ajouter un bâtiment')
      // 12 m by 8 m, south-west of the villa. The first corner touched again closes it.
      for (const corner of [[-21, -24], [-9, -24], [-9, -16]] as const) await touch(visitor, at(corner))
      // While the outline is drawn, « Annuler » takes back its last corner, and not the height that was given before: with no corner left, it is off.
      await inSite(visitor, 'Annuler')
      must(await site(visitor).getByRole('button', { name: 'Fermer le contour' }).isDisabled(), '« Annuler » did not take back the last corner of the outline that is being drawn')
      await inSite(visitor, 'Annuler')
      await inSite(visitor, 'Annuler')
      must(await site(visitor).getByRole('button', { name: 'Annuler' }).isDisabled(), '« Annuler » would go on after the last corner, to a change of before that nobody sees')
      for (const corner of [[-21, -24], [-9, -24], [-9, -16], [-21, -16], [-21, -24]] as const) await touch(visitor, at(corner))
      await see(site(visitor).getByRole('heading', { name: 'Bâtiment ajouté' }), 'The building that was added')
      await valueOf(figure(visitor, 'Hauteur'), 'The height that nobody gave', '')
      await give(visitor, 'Hauteur', '7')
      await see(site(visitor).getByText('Donnée par vous'), 'Who gave the height')
      await touch(visitor, at([-15, -23]))
      await valueOf(figure(visitor, 'Longueur du côté'), 'The south side of the new building', '12,00')

      await letGo(visitor)
      await inSite(visitor, 'Ajouter un arbre')
      await touch(visitor, at([4, -20]))
      await see(site(visitor).getByRole('heading', { name: 'Arbre ajouté' }), 'The tree that was added')
      await give(visitor, 'Hauteur', '8')
      // It follows the hand, and one step back returns it.
      await pull(visitor, at([4, -20]), at([8, -22]))
      await inSite(visitor, 'Annuler')

      await inSite(visitor, 'Supprimer')
      await see(site(visitor).getByRole('button', { name: 'Ajouter un arbre' }), 'After the tree was removed, what can be added')
      await inSite(visitor, 'Fermer le plan du site')
      // Everything that shows the surroundings counts the same neighbours: the three of the maps and the new one, with the two heights that were given.
      await see(panel(visitor).getByRole('listitem').filter({ hasText: 'Hauteur donnée par vous' }).getByText('2', { exact: true }), 'The workshop and the new building among the neighbours of the panel')
      await see(panel(visitor).getByRole('listitem').filter({ hasText: 'Contour ou place donnés par vous' }).getByText('1', { exact: true }), 'The outline given by the architect among the neighbours of the panel')
      return 'building of 12 × 8 m, tree'
    },
  },
  {
    name: 'a copy of a project with surroundings brings its maps to an empty browser', on: ['ipad'], sharpness: 0.2, limit: 150,
    async run(visitor) {
      await inTown(visitor)
      await openMenu(visitor)
      await press(visitor, visitor.page.getByRole('button', { name: /^Enregistrer une copie/ }), '« Enregistrer une copie »')
      await see(dialog(visitor).getByText(/avec les cartes des alentours/), 'The words that the maps are in the copy')
      const { name, content } = await fileFrom(visitor, () => press(visitor, dialog(visitor).getByRole('button', { name: 'Enregistrer', exact: true }), '« Enregistrer »'))
      const other = await visit(visitor.page.context().browser()!, visitor.address, visitor.device, { sharpness: 0.2 })
      try {
        await open(other)
        await openMenu(other)
        await pressButton(other, 'Tous les projets')
        await other.page.getByLabel('Fichier de projet').setInputFiles({ name, mimeType: 'application/octet-stream', buffer: content })
        await see(other.page.getByRole('banner').getByText(NAME), 'In the empty browser, the villa of the town')
        await openPanel(other, 'Alentours')
        // Without its maps, the panel would say that the place has to be chosen again.
        await see(button(other, 'Placer le bâtiment sur le plan du site'), 'In the empty browser, the maps of the town')
        await see(panel(other).getByRole('listitem').filter({ hasText: 'Hauteur mesurée' }).getByText('2', { exact: true }), 'In the empty browser, the two neighbours whose height the maps give')
      } finally {
        await other.leave()
      }
      return `a file of ${(content.length / 1000).toFixed(0)} KB`
    },
  },
]
