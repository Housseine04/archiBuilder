import { button, dialog, fileFrom, panel, press, pressButton, see, shown } from '../app.ts'
import { board, goTo, planFrom } from '../board.ts'
import type { Account } from '../credential.ts'
import { placeOf, tip, type Spot } from '../hands.ts'
import { closePanel, fill, openPanel } from '../house.ts'
import { HOUSE, onPlan, paperFiles, PLAN, planLines, WIDTH_LINE, type Seen } from '../paper.ts'
import { readPdf, readSvg, widthUnder } from '../ruler.ts'
import { metres, millimetres, must, until, type BrowserStep } from '../step.ts'
import { visit, type Visitor } from '../visitor.ts'
import { isIn } from '../walker.ts'
import { askOnline, clean, MARK, PATIENCE, pressIn, signIn } from './account.ts'

/** A set with its 3D views, drawn by a processor. */
const SET_PATIENCE = 150_000
/** Around a whole sheet on its table, in points of the screen. */
const MARGIN = 20
/** How far the storeys push a whole plan to the left, in points of the screen. */
const STOREYS = 24
/** How far the partition is pulled, in metres. */
const PULLED = 0.5

const sheetPanel = ({ page }: Visitor) => page.getByRole('region', { name: 'À propos de la feuille' })

/** What the architect says at the start: two storeys, the thicknesses, and how to draw. */
async function startOnline(visitor: Visitor) {
  const { page } = visitor
  await pressButton(visitor, 'Nouveau projet')
  await press(visitor, page.getByRole('textbox', { name: 'Nom du projet' }), 'The field « Nom du projet »')
  await page.keyboard.type(MARK)
  await see(page.getByRole('button', { name: 'En ligne', pressed: true }).or(page.getByRole('radio', { name: 'En ligne', checked: true })), 'The project online, as the first choice')
  await pressButton(visitor, 'Continuer')
  await fill(visitor, 'Étages', '2')
  await pressButton(visitor, 'La même partout')
  await fill(visitor, 'Hauteur de chaque étage', '3,00')
  await pressButton(visitor, 'Continuer')
  for (const [name, thickness] of [['Mur extérieur', '0,30'], ['Cloison', '0,10'], ['Plancher', '0,30']] as const) await fill(visitor, name, thickness)
  await pressButton(visitor, 'Continuer')
  await pressButton(visitor, 'A3')
  for (const kind of ['plans', 'coupes', 'façades']) await page.getByLabel(`Échelle des ${kind}`).selectOption('1:50')
  await fill(visitor, 'Hauteur de coupe des plans', '1,20')
  await fill(visitor, 'Auteur', 'Atelier Exemple')
  await pressButton(visitor, 'Aux faces finies')
  await pressButton(visitor, 'Continuer')
  await fill(visitor, 'Angle du nord', '90')
  await pressButton(visitor, 'Créer le projet')
  await see(page.getByRole('banner').getByText(MARK), 'The new project online', PATIENCE)
}

/** A plan, a section and a façade. The plan then gets its storey and its scale, from one written dimension. */
async function addSheets(visitor: Visitor) {
  const { page } = visitor
  await goTo(visitor, 'Feuilles')
  const files = await paperFiles(page)
  await see(page.getByText('Ajouter des feuilles'), 'The button « Ajouter des feuilles »')
  await page.locator('input[type=file][multiple]').first().setInputFiles(files)
  await press(visitor, button(visitor, `Ajouter ${files.length} feuilles`).and(page.locator(':enabled')), `The button « Ajouter ${files.length} feuilles »`)
  await see(sheetPanel(visitor), 'The first sheet, large', PATIENCE)
  await sheetPanel(visitor).getByLabel('Montre').selectOption({ label: 'Plan RDC' })

  const table = await placeOf(page.getByRole('application', { name: /^plan, touchez un chiffre/ }), 'The table under the sheet')
  const scale = Math.min((table.width - 2 * MARGIN) / PLAN.width, (table.height - 2 * MARGIN) / PLAN.height)
  const spot = (place: Spot): Spot => {
    const [x, y] = onPlan(place)
    return [table.middle[0] + (x - PLAN.width / 2) * scale, table.middle[1] + (y - PLAN.height / 2) * scale]
  }
  await tip(visitor).drag(spot([0, WIDTH_LINE]), spot([HOUSE.width, WIDTH_LINE]))
  await see(page.getByRole('region', { name: 'Un chiffre de la feuille' }), 'The keys to write the dimension')
  await page.keyboard.type('10,00')
  await pressButton(visitor, 'Noter')
  // The sheet is 16 m wide for 10 m of house: a hand is right to a few centimetres.
  const words = await sheetPanel(visitor).getByText(/^La feuille couvre/).innerText()
  const width = Number(/couvre ([\d,]+)/.exec(words)?.[1]?.replace(',', '.'))
  must(Math.abs(width - PLAN.width / PLAN.metre) < 0.15, `after the scale was given, the panel says « ${words} » for a sheet of 16 m`)
}

/** Without a Claude account: the pictures are made, and the answer is pasted as Claude would write it. */
async function readPlan(visitor: Visitor) {
  const { page } = visitor
  await press(visitor, sheetPanel(visitor).getByRole('button', { name: 'Lire avec Claude' }), 'The button « Lire avec Claude »')
  await press(visitor, dialog(visitor).getByRole('button', { name: /^plan/ }), 'The plan in the list of the sheets to read')
  await pressIn(visitor, 'Préparer les images')
  const answer = page.getByLabel('Réponse de Claude')
  await see(answer, 'The place for the answer of Claude', PATIENCE)
  const project = await theProject(visitor)
  const sheet = Object.values(project.sheets).find(({ name }) => name === 'plan')!
  const readings = (await askOnline(visitor, `GET /api/projects/${project.id}/readings`)).body as Array<{ sheet: string; parts: [Seen, ...Seen[]] }>
  await answer.fill(planLines(readings.find((one) => one.sheet === sheet.id)!.parts[0], sheet.size[0]))
  await pressIn(visitor, 'Reprendre la lecture')
  await pressIn(visitor, 'Vérifier')
  await pressButton(visitor, 'Tout accepter')
  await see(page.getByText('Rien à vérifier'), 'After everything was accepted, the words « Rien à vérifier »')
  await pressButton(visitor, 'Retour')
  await pressButton(visitor, "Caler d'après la lecture")
}

interface Known { id: string; sheets: Record<string, { id: string; name: string; size: [number, number] }> }

async function theProject(visitor: Visitor): Promise<Known> {
  const { projects } = (await askOnline(visitor, 'GET /api/projects')).body as { projects: Array<{ id: string; name: string; removed: unknown }> }
  const { id } = projects.find(({ name, removed }) => name === MARK && !removed)!
  return { ...((await askOnline(visitor, `GET /api/projects/${id}`)).body as { project: Known }).project, id }
}

/** A room in the list of the rooms, as « 27,01 ». */
async function areaOf(visitor: Visitor, room: string): Promise<number> {
  await openPanel(visitor, 'Tableaux')
  const row = panel(visitor).getByRole('button', { name: new RegExp(`^${room}`) })
  await see(row, `The room « ${room} » in the list`)
  const area = Number(/([\d,]+) m²/.exec((await row.innerText()).replace(/\s+/g, ' '))?.[1]?.replace(',', '.'))
  await closePanel(visitor)
  return area
}

/** The partition was read at 4,00 m from the corner: the study is 3,65 m by 7,40 m, which makes 27,01 m². Each centimetre adds 0,074 m². */
async function correctWall(visitor: Visitor) {
  await goTo(visitor, 'Dessin')
  await see(board(visitor), 'The plan to draw on')
  const before = await areaOf(visitor, 'Bureau')
  must(Math.abs(before - 27.01) < 0.3, `after the reading, the study has ${before} m² instead of 27,01 m²`)
  // The sheet and the house have the same middle, and the plan shows both, beside the storeys that stand over its right side.
  const { width } = await placeOf(board(visitor), 'The plan to draw on')
  const plan = await planFrom(visitor, [0.5 - STOREYS / width, 0.5])
  const [x, y] = [HOUSE.partition.at - HOUSE.width / 2, -HOUSE.depth / 4]
  await plan.tap(x, y)
  await see(button(visitor, 'Retourner'), 'What can be done with the partition')
  await plan.drag([x, y], [x + PULLED, y])
  const after = await areaOf(visitor, 'Bureau')
  const moved = (after - before) / (HOUSE.depth - 2 * HOUSE.wall)
  must(Math.abs(moved - PULLED) < 0.06, `the partition was pulled by 0,50 m, and the study is ${metres(moved)} wider`)
}

/** The reading and the hand of the architect, on paper. */
async function planIsToScale(visitor: Visitor) {
  await goTo(visitor, 'Plans')
  await see(visitor.page.getByRole('img', { name: 'Plan RDC', exact: true }), 'The plan on its sheet', PATIENCE)
  const { content } = await fileFrom(visitor, () => pressButton(visitor, 'SVG'))
  // 10 m at 1:50.
  const width = widthUnder(readSvg(content.toString()), '10,00')
  must(Math.abs(width - 200) < 0.2, `at 1:50 the house is ${millimetres(width)} wide on paper instead of 200,0 mm`)
}

async function visitWithPeople(visitor: Visitor) {
  await goTo(visitor, 'Maquette')
  await shown(visitor)
  await openPanel(visitor, 'Personnes')
  await pressButton(visitor, 'Animer la scène')
  await closePanel(visitor)
  await goTo(visitor, 'Visite')
  await isIn(visitor, /^Séjour ?RDC$/, 'the visit does not start behind the front door')
  await pressButton(visitor, 'Quitter la visite')
}

async function exportAll(visitor: Visitor): Promise<number> {
  await goTo(visitor, 'Plans')
  await pressButton(visitor, 'Croquis')
  await see(button(visitor, 'Le site'), 'The croquis of the site', PATIENCE)
  await pressButton(visitor, 'Dessins techniques')
  await pressButton(visitor, 'Tout exporter')
  // Nothing is drawn there yet, and the app says so.
  await see(dialog(visitor).getByText(/^Plan R\+1/), 'The plan that is left out of the set, by its name')
  const { content } = await fileFrom(visitor, () => pressIn(visitor, 'Exporter'), SET_PATIENCE)
  const pages = readPdf(content)
  const titles = ['Plan RDC', 'Façade sud', 'Le site', 'Les façades']
  const absent = titles.filter((title) => !pages.some(({ texts }) => texts.some(({ text }) => text === title)))
  must(absent.length === 0, `these pages are missing from the set: ${absent.join(', ')}`)
  return pages.length
}

/** The link is opened on a phone, by somebody without an account. */
async function showToClient(visitor: Visitor) {
  await press(visitor, visitor.page.getByRole('banner').getByRole('button').first(), 'The name of the project')
  await pressButton(visitor, 'Liens pour vos clients')
  await pressIn(visitor, 'Créer un lien')
  await pressIn(visitor, 'Créer')
  const address = dialog(visitor).getByLabel('Adresse à envoyer')
  await see(address, 'The address of the link')
  const client = await visit(visitor.page.context().browser()!, visitor.address, 'phone', { sharpness: 0.2 })
  try {
    await client.page.goto(await address.inputValue())
    await see(client.page.getByRole('heading', { name: MARK }), 'For a client, the title of the link', PATIENCE)
    await shown(client)
    await pressButton(client, 'Plans')
    await see(client.page.getByRole('img', { name: 'Plan RDC' }), 'For a client, the plan of the ground floor', PATIENCE)
  } finally {
    await client.leave()
  }
  await pressIn(visitor, 'Terminé')
  await pressIn(visitor, 'Fermer')
}

/** The project is seen without a connection, cannot be changed, and can again once it is back. */
async function cutAndBack(visitor: Visitor) {
  const { page } = visitor
  const words = page.getByText('Pas de connexion.')
  await goTo(visitor, 'Dessin')
  await page.context().setOffline(true)
  await see(words, 'Without a connection, the words about it', PATIENCE)
  await see(board(visitor), 'Without a connection, the plan')
  must(await page.getByRole('banner').getByRole('button', { name: 'Annuler' }).isDisabled(), 'without a connection, the last step can be undone')
  await page.context().setOffline(false)
  await until(() => words.isVisible(), (isSeen) => !isSeen, () => 'the connection is back, and the app still says that there is none', PATIENCE)
  await until(() => page.getByRole('banner').getByRole('button', { name: 'Annuler' }).isEnabled(), Boolean, () => 'the connection is back, and nothing can be undone', PATIENCE)
}

/** The first day of a project, from the sheets of the architect to the phone of the client. The surroundings are left out: they would ask the public maps at each run. */
export const wholePath = (account: Account | null): BrowserStep[] => [
  {
    name: 'online: a project is read from its sheets, corrected, visited, printed and shown', on: ['ipad'], sharpness: 0.2, limit: 420,
    async run(visitor) {
      await signIn(visitor, account)
      await startOnline(visitor)
      await addSheets(visitor)
      await readPlan(visitor)
      await correctWall(visitor)
      await planIsToScale(visitor)
      await visitWithPeople(visitor)
      const pages = await exportAll(visitor)
      await showToClient(visitor)
      await cutAndBack(visitor)
      await visitor.page.reload()
      await see(visitor.page.getByRole('banner').getByText(MARK), 'After the page is opened again, the project online', PATIENCE)
      await clean(visitor)
      return `${pages} pages in the set`
    },
  },
]
