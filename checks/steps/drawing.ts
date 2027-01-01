import { button, fileFrom, needs, panel, press, pressButton, see } from '../app.ts'
import { board, correct, drawnOn, give, goTo, pick, planFrom, redo, undo, type Plan } from '../board.ts'
import { readSvg, widthUnder } from '../ruler.ts'
import { millimetres, must, type BrowserStep } from '../step.ts'
import type { Visitor } from '../visitor.ts'
import { isIn, standing, walkerOf } from '../walker.ts'

/**
 * An invented house, from an empty project to a building that one visits. All is in metres from its south-west corner.
 * Ground floor: 10 by 8, its north-east corner cut off by 3 on both sides. First floor: the same without the 4 on the west,
 * which are a terrace. External walls of 0,40 drawn on their outside face, partitions of 0,10 drawn on their middle.
 */
const NAME = 'Maison de la digue'

/** In square metres, as a surveyor would find them. */
const AREAS = [
  // From 0,40 to 3,95 = 3,55 across, and from 0,40 to 2,95 = 2,55 deep: 9,0525.
  ['Bureau', '9,05 m²'],
  // 3,55 across, and from 3,05 to 7,60 = 4,55 deep: 16,1525.
  ['Cuisine', '16,15 m²'],
  // From 4,05 to 9,60 = 5,55 across and 7,20 deep: 39,96. The slanted wall meets the two others at 4,834 and at 6,834: it takes 2,766² / 2 = 3,825.
  ['Séjour', '36,14 m²'],
  // From 4,40 to 9,60 = 5,20 across and 7,20 deep: 37,44, less the same 3,825.
  ['Chambre', '33,62 m²'],
  // From 0,40 to 4,00 = 3,60 across and 7,20 deep: 25,92.
  ['Terrasse', '25,92 m²'],
] as const

/** 10 m at 1:50. */
const WIDTH = { figure: '10,00', onPaper: 200 }
const PRECISION = 0.2

export async function fill(visitor: Visitor, label: string, text: string) {
  const field = visitor.page.getByRole('textbox', { name: label, exact: true })
  await press(visitor, field, `The field « ${label} »`)
  await visitor.page.keyboard.type(text)
  await visitor.page.keyboard.press('Enter')
}

/** Everything that the architect knows at the start. He says nothing of the place and of the north. */
async function startProject(visitor: Visitor) {
  const { page } = visitor
  await page.goto(visitor.address.href)
  await pressButton(visitor, 'Nouveau projet')
  await press(visitor, page.getByRole('textbox', { name: 'Nom du projet' }), 'The field « Nom du projet »')
  await page.keyboard.type(NAME)
  await pressButton(visitor, 'Continuer')
  await fill(visitor, 'Étages', '2')
  await pressButton(visitor, 'La même partout')
  await fill(visitor, 'Hauteur de chaque étage', '3,00')
  await pressButton(visitor, 'Continuer')
  for (const [name, thickness] of [['Mur extérieur', '0,40'], ['Cloison', '0,10'], ['Plancher', '0,30'], ['Toiture', '0,35']] as const) await fill(visitor, name, thickness)
  await pressButton(visitor, 'Continuer')
  await pressButton(visitor, 'A3')
  for (const kind of ['plans', 'coupes', 'façades']) await page.getByLabel(`Échelle des ${kind}`).selectOption('1:50')
  await fill(visitor, 'Hauteur de coupe des plans', '1,20')
  for (const [name, text] of [['Projet', NAME], ['Client', 'Madame Exemple'], ['Auteur', 'Atelier Exemple']] as const) await fill(visitor, name, text)
  await pressButton(visitor, 'Aux faces finies')
  await pressButton(visitor, 'Créer maintenant')
  await see(board(visitor), 'The plan of the new project')
}

/** A composition that has been drawn before brings its own mark. */
async function check(visitor: Visitor, name: string, isOn: boolean) {
  const mark = visitor.page.getByRole('switch', { name })
  await see(mark, `The choice « ${name} »`)
  if ((await mark.getAttribute('aria-checked') === 'true') !== isOn) await press(visitor, mark, `The choice « ${name} »`)
}

/** Typed lengths and angles make what the hand only shows. */
async function groundWalls(visitor: Visitor, plan: Plan) {
  await pressButton(visitor, 'Mur')
  await pick(visitor, 'Composition', 'Mur extérieur')
  await pressButton(visitor, 'Le tracé suit la face droite')
  await check(visitor, 'Extérieur', true)
  await pick(visitor, 'Haut', 'R+1 (+3,00)')
  await plan.tap(0, 0)
  await plan.tap(9.8, 0.1)
  await correct(visitor, 'Longueur', '10')
  await plan.tap(10.1, 4.8)
  await correct(visitor, 'Longueur', '5')
  await plan.tap(7.1, 7.9)
  await correct(visitor, 'Angle', '135')
  // The diagonal of 3 by 3.
  await correct(visitor, 'Longueur', '4,2426')
  await plan.tap(0.1, 8)
  await plan.tap(0, 0)

  await pick(visitor, 'Composition', 'Cloison')
  await pressButton(visitor, 'Le tracé suit le milieu')
  await check(visitor, 'Extérieur', false)
  await plan.drag([4, 0.1], [4, 7.9])
  await pressButton(visitor, 'Terminer')
  // It ends against the other one.
  await plan.drag([0.1, 3], [4, 3])
  await pressButton(visitor, 'Terminer')
}

async function openings(visitor: Visitor, kind: 'Porte' | 'Fenêtre', [width, height, sill]: readonly [string, string, string], places: () => Promise<void>) {
  await pressButton(visitor, 'Ouverture')
  await pressButton(visitor, kind)
  await give(visitor, 'Largeur', width)
  await give(visitor, 'Hauteur', height)
  await give(visitor, kind === 'Porte' ? 'Seuil' : 'Allège', sill)
  await places()
}

async function groundFloor(visitor: Visitor, plan: Plan) {
  await groundWalls(visitor, plan)
  await openings(visitor, 'Porte', ['0,90', '2,10', '0'], async () => {
    await plan.tap(8, 0.2)
    await plan.tap(4, 1.5)
    await plan.tap(4, 5.5)
  })
  await openings(visitor, 'Fenêtre', ['1,20', '1,20', '0,90'], async () => {
    await plan.tap(2, 0.2)
    await plan.tap(0.2, 5.5)
    await plan.tap(8.4, 6.4)
  })
  await pressButton(visitor, 'Dalle')
  await pick(visitor, 'Composition', 'Plancher')
  await plan.tap(7, 3)
  await pressButton(visitor, 'Escalier')
  await pick(visitor, 'Arrivée', 'R+1 (+3,00)')
  await give(visitor, 'Largeur', '1,00')
  await give(visitor, 'Contremarches', '17')
  await give(visitor, 'Paillasse', '0,18')
  await pressButton(visitor, 'Palier')
  await plan.tap(5, 3.6)
  await plan.tap(5, 6.8)
  await plan.tap(7, 6.8)
  await pressButton(visitor, 'Terminer')
}

async function firstFloor(visitor: Visitor, plan: Plan) {
  await drawnOn(visitor, 'R+1')
  await pressButton(visitor, 'Dalle')
  // It follows the walls under it, and what is drawn inside is the hole for the stair.
  await plan.tap(7, 3)
  await plan.drag([4.5, 3.6], [7, 7.3])
  await pressButton(visitor, 'Mur')
  await pick(visitor, 'Composition', 'Mur extérieur')
  await pressButton(visitor, 'Le tracé suit la face droite')
  await check(visitor, 'Extérieur', true)
  // The corners hold on to those of the ground floor.
  for (const [x, y] of [[4, 0], [10, 0], [10, 5], [7, 8], [4, 8], [4, 0]] as const) await plan.tap(x, y)
  await openings(visitor, 'Porte', ['0,90', '2,10', '0'], () => plan.tap(4.2, 2))
  await openings(visitor, 'Fenêtre', ['2,00', '1,20', '0,90'], () => plan.tap(9.8, 2.5))
  await pressButton(visitor, 'Toit')
  await pick(visitor, 'Composition', 'Toiture')
  await pick(visitor, 'Dessus', 'Toiture (+6,00)')
  await plan.tap(8, 2)
  await pressButton(visitor, 'Garde-corps')
  await give(visitor, 'Hauteur', '1,10')
  for (const [x, y] of [[4, 0], [0, 0], [0, 8], [4, 8]] as const) await plan.tap(x, y)
  await pressButton(visitor, 'Terminer')
}

async function nameRooms(visitor: Visitor, plan: Plan) {
  const named = async (name: string, x: number, y: number) => {
    await press(visitor, visitor.page.getByRole('group', { name: 'Noms usuels' }).getByRole('button', { name, exact: true }), `The name « ${name} »`)
    await plan.tap(x, y)
  }
  await pressButton(visitor, 'Pièce')
  await named('Chambre', 8.5, 2.5)
  await pressButton(visitor, 'Terrasse')
  await visitor.page.getByRole('textbox', { name: 'Nom' }).fill('Terrasse')
  await plan.tap(2, 4)
  await drawnOn(visitor, 'RDC')
  await pressButton(visitor, 'Intérieur')
  await named('Bureau', 2, 1.5)
  await named('Cuisine', 2, 5.5)
  await named('Séjour', 7.5, 3)
}

export async function openPanel(visitor: Visitor, name: string) {
  const rail = visitor.page.getByRole('navigation', { name: 'Panneaux' }).getByRole('button', { name })
  if (await rail.getAttribute('aria-expanded') === 'false') await press(visitor, rail, `The panel « ${name} »`)
}
export const closePanel = (visitor: Visitor) => pressButton(visitor, 'Fermer le panneau')

/** The furniture that goes with the name of the room, one piece more, and one finish. */
async function furnish(visitor: Visitor, plan: Plan) {
  await pressButton(visitor, 'Meubler la pièce')
  await pressButton(visitor, 'Meuble')
  const library = visitor.page.getByRole('complementary', { name: 'Meubles' })
  await press(visitor, library.getByRole('button', { name: 'Bureau', exact: true }), 'The furniture of an office')
  await press(visitor, library.getByRole('listitem').getByRole('button', { name: /^Bureau/ }), 'The desk')
  await plan.tap(2, 2.6)
  await pressButton(visitor, 'Sélection')
  await plan.tap(7.5, 3)
  await openPanel(visitor, 'Valeurs')
  await press(visitor, panel(visitor).getByText('Sol', { exact: true }), 'The finish of the floor')
  await press(visitor, panel(visitor).getByRole('button', { name: 'Parquet chêne' }), 'The finish « Parquet chêne »')
  await closePanel(visitor)
}

/** The list of the rooms says what the hand calculation says. */
async function areasAreRight(visitor: Visitor, when: string) {
  await openPanel(visitor, 'Tableaux')
  for (const [name, area] of AREAS) {
    const room = panel(visitor).getByRole('button', { name: new RegExp(`^${name}`) })
    await see(room, `${when}, the room « ${name} » in the list`)
    const text = (await room.innerText()).replace(/\s+/g, ' ')
    must(text.includes(area), `${when}, the list says « ${text} » and the hand calculation ${area}`)
  }
  await closePanel(visitor)
}

async function visitIt(visitor: Visitor) {
  await goTo(visitor, 'Visite')
  await isIn(visitor, /^Séjour ?RDC$/, 'the visit does not start behind the front door')
  const walkTo = await walkerOf(visitor, await standing(visitor))
  await walkTo(6.3, 2.6)
  await walkTo(5, 2.8)
  // Up the first flight, across the landing, and up the second flight.
  await walkTo(5, 6.8)
  await walkTo(7.3, 6.8)
  await isIn(visitor, /^Chambre ?R\+1$/, 'the stair does not lead through its hole to the first floor')
  await pressButton(visitor, 'Quitter la visite')
  await see(board(visitor), 'After the visit, the plan')
}

async function planIsToScale(visitor: Visitor) {
  await goTo(visitor, 'Plans')
  await see(visitor.page.getByRole('img', { name: 'Plan RDC', exact: true }), 'The plan of the ground floor on its sheet')
  const { content } = await fileFrom(visitor, () => pressButton(visitor, 'SVG'))
  const sheet = readSvg(content.toString())
  must(sheet.texts.some(({ text }) => text.includes('1:50')), 'the sheet does not say its scale')
  const width = widthUnder(sheet, WIDTH.figure)
  must(Math.abs(width - WIDTH.onPaper) < PRECISION, `at 1:50 the house is ${millimetres(width)} wide on paper instead of ${millimetres(WIDTH.onPaper)}`)
}

async function timesUntilDisabled(visitor: Visitor, name: string, what: ReturnType<typeof undo>) {
  let times = 0
  while (await what.isEnabled()) {
    await press(visitor, what, `The button « ${name} »`)
    must(++times < 200, `« ${name} » never comes to an end`)
  }
  return times
}

export const drawing: BrowserStep[] = [
  {
    name: 'a house is drawn from an empty project, visited and printed', on: ['ipad', 'laptop'], sharpness: 0.2, limit: 240,
    async run(visitor) {
      const { page } = visitor
      await page.goto(visitor.address.href)
      await see(button(visitor, 'Nouveau projet').or(button(visitor, 'Plans')), 'The app')
      await needs(button(visitor, 'Nouveau projet'), 'a list of projects')
      await startProject(visitor)
      must(await page.getByRole('navigation', { name: 'Écrans' }).getByRole('button', { name: 'Visite' }).isDisabled(), 'one can visit a project in which nothing is drawn')
      const plan = await planFrom(visitor, [0.28, 0.25])
      await groundFloor(visitor, plan)
      await firstFloor(visitor, plan)
      await nameRooms(visitor, plan)
      await furnish(visitor, plan)
      await areasAreRight(visitor, 'Once it is drawn')
      await visitIt(visitor)
      await planIsToScale(visitor)

      await goTo(visitor, 'Dessin')
      const steps = await timesUntilDisabled(visitor, 'Annuler', undo(visitor))
      await openPanel(visitor, 'Tableaux')
      await see(panel(visitor).getByText("Aucune pièce n'a encore de nom."), 'After everything was undone, the empty list of rooms')
      await closePanel(visitor)
      const again = await timesUntilDisabled(visitor, 'Rétablir', redo(visitor))
      must(again === steps, `${steps} steps were undone and ${again} done again`)
      await areasAreRight(visitor, 'After everything was done again')

      await page.reload()
      await see(page.getByRole('banner').getByText(NAME), 'After the page is opened again, the house')
      await areasAreRight(visitor, 'After the page is opened again')
      return `${steps} steps`
    },
  },
]
