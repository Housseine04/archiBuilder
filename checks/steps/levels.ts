import { dialog, fileFrom, panel, press, pressButton, see, seeGone } from '../app.ts'
import { correct, drawnOn, give, goTo, pick, planFrom, type Plan } from '../board.ts'
import { point, type Spot } from '../hands.ts'
import { answerWith, areasAreRight, check, closePanel, fill, openings, openPanel, startProject, usualName, type Start } from '../house.ts'
import { readPdf, widthUnder } from '../ruler.ts'
import { millimetres, must, type BrowserStep } from '../step.ts'
import type { Visitor } from '../visitor.ts'
import { isIn, map, standing, walkerOf } from '../walker.ts'

/**
 * An invented house on levels that are not storeys. All is in metres from the south-west corner of its walls, 12 by 8.
 * The west wall is curved: it goes out by 1,00 in its middle, so its radius is (4² + 1²) / 2 = 8,50 and its centre is at 7,50 / 4,00.
 * West of the partition at 7,50 the floors are at -2,60, at 0,00 and at +2,80; east of it there is one at +1,40, and nothing above it
 * up to the roof. Two stairs of eight risers lead through it from the ground floor to the first floor.
 * The roof has two slopes of 40°, with their feet at +3,80.
 */
const START: Start = {
  name: 'Maison du versant', storeys: '2', cellars: '1', heights: { 'R-1': '2,60', RDC: '2,80', 'R+1': '1,00' }, format: 'A2',
  // The thickness of the partition is asked for later.
  thicknesses: { 'Mur extérieur': '0,40', Plancher: '0,30', Toiture: '0,30' },
}

/** In square metres, as a surveyor would find them. */
const AREAS = [
  // 7,60 - 0,80 = 6,80 by 7,20.
  ['Cave', '48,96 m²'],
  // Under the arc of 8,10 (the inside of the wall), 3,60 on both sides of its centre: 3,60 × √(8,10² - 3,60²) + 8,10² × asin(3,60 / 8,10)
  // = 26,122 + 30,217 = 56,339. The half of the partition, 0,05 × 7,20 = 0,36, is not of the room.
  ['Séjour', '55,98 m²'],
  // From 7,55 to 11,60 = 4,05 by 7,20.
  ['Bureau', '29,16 m²'],
  // Where one stands under 1,80. The roof is 0,30 thick, which is 0,30 / cos 40° = 0,392 upright, and the attic begins at +2,80:
  // 3,80 - 0,392 - 2,80 + d × tan 40° = 1,80 at d = 1,420 from the outside. This leaves 4,00 - 1,420 = 2,580 on both sides of the
  // centre of the same arc, up to the open part at 7,50: 2,580 × √(8,10² - 2,580²) + 8,10² × asin(2,580 / 8,10) = 19,809 + 21,268.
  ['Chambre', '41,08 m²'],
] as const

/** The cellar, 7,60 m at 1:50. A ruler finds no upright line at the curved wall of the other storeys. */
const WIDTH = { figure: '7,60', onPaper: 152 }
const PRECISION = 0.2
/** 3,80 + 4,00 × tan 40° = 7,156. */
const RIDGE = '+7,16'
const PAGES = ['Plan R-1', 'Plan RDC', 'Plan R+1', 'Plan de toiture', 'Coupe AA', 'Façade vue du bas du plan', 'Façade vue de la droite du plan', 'Façade vue du haut du plan', 'Façade vue de la gauche du plan', 'Vue de la rue', "Vue d'angle", 'Vue de dessus', "L'angle", 'Le site', 'Le volume', 'La coupe', 'Les plans', 'Les façades']
/** Three 3D views at the size of a sheet take a while without a graphics card. */
const SET_PATIENCE = 120_000

/** How far the curved wall goes out, in metres. */
const CURVE = 1

/** Walls of 0,40 drawn on their outside face, around a rectangle from the corner. The last one is then selected. */
async function outsideWalls(visitor: Visitor, plan: Plan, width: number, top: string) {
  await pressButton(visitor, 'Mur')
  await pick(visitor, 'Composition', 'Mur extérieur')
  await pressButton(visitor, 'Le tracé suit la face droite')
  await check(visitor, 'Extérieur', true)
  await pick(visitor, 'Haut', top)
  await plan.tap(0, 0)
  await plan.tap(width - 0.1, 0.1)
  await correct(visitor, 'Longueur', `${width}`.replace('.', ','))
  await plan.tap(width + 0.1, 7.9)
  await correct(visitor, 'Longueur', '8')
  await plan.tap(0.1, 8)
  await plan.tap(0, 0)
}

/** Pulls the middle of the west wall to the outside, then says by how much. */
async function curved(visitor: Visitor, plan: Plan) {
  await plan.drag([0, 4], [-0.9, 4])
  await correct(visitor, 'Rayon', '8,5')
}

async function stair(visitor: Visitor, plan: Plan, { from, to, width, risers, line }: { from: string; to: string; width: string; risers: string; line: readonly [Spot, Spot] }) {
  await pressButton(visitor, 'Escalier')
  await pick(visitor, 'Départ', from)
  await pick(visitor, 'Arrivée', to)
  await give(visitor, 'Largeur', width)
  await give(visitor, 'Contremarches', risers)
  await give(visitor, 'Paillasse', '0,18')
  for (const [x, y] of line) await plan.tap(x, y)
  await pressButton(visitor, 'Terminer')
}

async function halfLevel(visitor: Visitor) {
  await openPanel(visitor, 'Valeurs')
  await pressButton(visitor, 'Ajouter un niveau')
  await fill(visitor, 'Hauteur', '1,40')
  await fill(visitor, 'Nom', 'Demi-niveau')
  await closePanel(visitor)
}

async function groundFloor(visitor: Visitor, plan: Plan) {
  await outsideWalls(visitor, plan, 12, 'R+1 (+2,80)')
  await curved(visitor, plan)
  await pick(visitor, 'Composition', 'Cloison')
  await pressButton(visitor, 'Le tracé suit le milieu')
  await check(visitor, 'Extérieur', false)
  await plan.drag([7.5, 0.1], [7.5, 7.9])
  await pressButton(visitor, 'Terminer')
  await openings(visitor, 'Porte', ['0,90', '2,10', '0'], async () => {
    await plan.tap(3, 0.2)
    await plan.tap(7.5, 0.95)
  })
  await openings(visitor, 'Fenêtre', ['1,60', '1,30', '0,90'], () => plan.tap(3, 7.8))

  await pressButton(visitor, 'Dalle')
  await pick(visitor, 'Composition', 'Plancher')
  await plan.tap(4, 4)
  // What is drawn inside is a hole: for the lower half of the house, and for the stair of the cellar.
  await plan.drag([7.55, 0.4], [11.6, 7.6])
  await plan.drag([2.5, 6.65], [6.1, 7.6])
  await pick(visitor, 'Dessus', 'Demi-niveau (+1,40)')
  await plan.drag([7.55, 0.4], [11.6, 7.6])
  await plan.drag([7.55, 0.4], [9.6, 1.6])
  await stair(visitor, plan, { from: 'RDC (±0,00)', to: 'Demi-niveau (+1,40)', width: '1,00', risers: '8', line: [[7.55, 0.9], [9.6, 0.9]] })
  await stair(visitor, plan, { from: 'Demi-niveau (+1,40)', to: 'R+1 (+2,80)', width: '1,00', risers: '8', line: [[9.6, 2.6], [7.55, 2.6]] })
}

async function cellar(visitor: Visitor, plan: Plan) {
  await drawnOn(visitor, 'R-1')
  await outsideWalls(visitor, plan, 7.6, 'RDC (±0,00)')
  await pressButton(visitor, 'Dalle')
  await pick(visitor, 'Composition', 'Plancher')
  await plan.tap(4, 4)
  await stair(visitor, plan, { from: 'R-1 (−2,60)', to: 'RDC (±0,00)', width: '0,90', risers: '15', line: [[6, 7.15], [2.5, 7.15]] })
}

/** The gables are drawn as high as the eaves, then taken up to the roof. */
async function attic(visitor: Visitor, plan: Plan) {
  await drawnOn(visitor, 'R+1')
  await pressButton(visitor, 'Dalle')
  await pick(visitor, 'Composition', 'Plancher')
  await plan.tap(4, 4)
  await plan.drag([7.5, 0.4], [11.6, 7.6])
  await outsideWalls(visitor, plan, 12, 'Toiture (+3,80)')
  await curved(visitor, plan)
  await pressButton(visitor, 'Toit')
  await pick(visitor, 'Composition', 'Toiture')
  await pick(visitor, 'Dessus', 'Toiture (+3,80)')
  await pressButton(visitor, 'Deux versants')
  await give(visitor, 'Pente', '40')
  await plan.tap(4, 4)
  await pressButton(visitor, 'Lucarne')
  await plan.drag([3, 1.5], [4.8, 2.5])
  for (const [label, text] of [['Largeur', '1,80'], ['Hauteur', '1,30'], ['Épaisseur des murs', '0,20']] as const) await correct(visitor, label, text)
}

/** The roof closes the gables only once they reach it, and they then end under its slopes. Until then the app says that they are open. */
async function gables(visitor: Visitor, plan: Plan) {
  const open = panel(visitor).getByText(/s'arrêtent? sous .+ de vide au-dessus/)
  await openPanel(visitor, 'Questions')
  await see(open, 'The warning about the gables that the roof leaves open')
  await closePanel(visitor)
  await pressButton(visitor, 'Sélection')
  for (const [x, y] of [[11.8, 2], [-0.7, 3.2]] as const) {
    await plan.tap(x, y)
    await openPanel(visitor, 'Valeurs')
    await pressButton(visitor, "Monter jusqu'au toit")
    await closePanel(visitor)
  }
  await openPanel(visitor, 'Questions')
  await see(panel(visitor).getByText('Questions', { exact: true }), 'The panel « Questions »')
  await seeGone(open, 'The warning about the gables, once they reach the roof')
  await closePanel(visitor)
}

async function nameRooms(visitor: Visitor, plan: Plan) {
  const named = async (name: string, x: number, y: number) => {
    await usualName(visitor, name)
    await plan.tap(x, y)
  }
  await pressButton(visitor, 'Pièce')
  await named('Chambre', 4, 4)
  await pressButton(visitor, 'Vide')
  await named('Double hauteur', 10, 4)
  await drawnOn(visitor, 'RDC')
  await pressButton(visitor, 'Intérieur')
  await named('Séjour', 4, 4)
  await named('Bureau', 10.5, 5)
  await drawnOn(visitor, 'R-1')
  await named('Cave', 3, 3)
}

/** What was left open at the start, and what only the architect can decide: what counts as the area of a room. */
async function answerAll(visitor: Visitor) {
  await openPanel(visitor, 'Terrain')
  await fill(visitor, 'Sol extérieur', '-0,15')
  await openPanel(visitor, 'Questions')
  await pressButton(visitor, 'Répondre une à une')
  await answerWith(visitor, '0,10')
  await pressButton(visitor, 'Répondre une à une')
  await answerWith(visitor, '1,80')
  await press(visitor, panel(visitor).getByRole('radio', { name: /^Oui/ }), 'The answer « Oui »')
  await pressButton(visitor, 'Oui')
  await see(panel(visitor).getByText('Aucune question.'), 'After the last answer, « Aucune question. »')
  await closePanel(visitor)
}

/** A place of the small plan, on the screen. Its walls begin where the curved one goes out most. */
const onMap = (visitor: Visitor, place: Spot): Promise<Spot> => map(visitor).locator('path').first().evaluate((walls, [x, y]) => {
  const { x: left, y: top, height } = (walls as SVGPathElement).getBBox()
  const { x: across, y: down } = new DOMPoint(left + x, top + height - y).matrixTransform((walls as SVGPathElement).getScreenCTM()!)
  return [across, down] as const
}, [place[0] + CURVE, place[1]] as const)

/** From the street to the attic by the two half stairs, then down to the cellar. */
async function visitIt(visitor: Visitor) {
  await goTo(visitor, 'Visite')
  await see(map(visitor), 'The small plan')
  await isIn(visitor, /RDC$/, 'the visit does not start on the ground floor')
  const [x, y] = await standing(visitor)
  const walkTo = await walkerOf(visitor, [x - CURVE, y])
  await point(visitor, await onMap(visitor, [3, -1.2]))
  await walkTo(3, 1.2)
  await isIn(visitor, /^Séjour ?RDC$/, 'one does not enter from the street')
  // In short walks, so as to come straight to the door and to the steps behind it.
  for (const x of [5.5, 6.5, 7.5, 8.5, 10.3]) await walkTo(x, 0.95)
  await isIn(visitor, /^Bureau ?RDC$/, 'the first half stair does not lead to the lower half of the house')
  for (const x of [10.3, 9.5, 8.5, 7]) await walkTo(x, 2.6)
  await isIn(visitor, /^Chambre ?R\+1$/, 'the second half stair does not lead under the roof')

  await press(visitor, visitor.page.getByRole('group', { name: "Aller à l'étage" }).getByRole('button', { name: 'RDC' }), 'The button « RDC »')
  await isIn(visitor, /RDC$/, '« RDC » does not lead to the ground floor')
  await point(visitor, await onMap(visitor, [1.5, 6]))
  await walkTo(1.8, 7.1)
  await walkTo(6.6, 7.15)
  await isIn(visitor, /^Cave ?R-1$/, 'the stair of the cellar does not lead down through its hole')
  await pressButton(visitor, 'Quitter la visite')
}

/** One file with every drawing, view and croquis, each on its own sheet. */
async function exportAll(visitor: Visitor, plan: Plan) {
  await goTo(visitor, 'Dessin')
  await drawnOn(visitor, 'RDC')
  await pressButton(visitor, 'Coupe')
  await plan.drag([-2, 4], [13, 4])
  await goTo(visitor, 'Plans')
  await pressButton(visitor, 'Tout exporter')
  await see(dialog(visitor).getByText('Un PDF en A2 : 4 plans, 1 coupe, 4 façades, 3 vues 3D, 6 croquis.'), 'What the set contains')
  const { content } = await fileFrom(visitor, () => press(visitor, dialog(visitor).getByRole('button', { name: 'Exporter' }), 'The button « Exporter »'), SET_PATIENCE)
  const pages = readPdf(content)
  // A long title takes two lines of the title block.
  const absent = PAGES.filter((title, i) => !pages[i]?.texts.map(({ text }) => text).join(' ').includes(title))
  must(absent.length === 0 && pages.length === PAGES.length, `the file has ${pages.length} pages, and these are missing or not in this order: ${absent.join(', ')}`)
  const width = widthUnder(pages[0]!, WIDTH.figure)
  must(Math.abs(width - WIDTH.onPaper) < PRECISION, `at 1:50 the cellar is ${millimetres(width)} wide on paper instead of ${millimetres(WIDTH.onPaper)}`)
  must(pages[4]!.texts.some(({ text }) => text === RIDGE), `the section does not say that the ridge is at ${RIDGE}`)
  return `${pages.length} pages`
}

export const levels: BrowserStep[] = [
  {
    name: 'a house with a cellar, a half storey, a curved wall and a sloped roof is drawn, visited and printed', on: ['ipad', 'laptop'], sharpness: 0.2, limit: 300,
    async run(visitor) {
      await startProject(visitor, START)
      await halfLevel(visitor)
      const plan = await planFrom(visitor, [0.25, 0.25])
      await groundFloor(visitor, plan)
      await cellar(visitor, plan)
      await attic(visitor, plan)
      await gables(visitor, plan)
      await nameRooms(visitor, plan)
      await answerAll(visitor)
      await areasAreRight(visitor, AREAS, 'Once it is drawn')
      await visitIt(visitor)
      return exportAll(visitor, plan)
    },
  },
]
