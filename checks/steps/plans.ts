import { button, dialog, fileFrom, needs, open, openDrawing, press, pressButton, see } from '../app.ts'
import { fingers, placeOf } from '../hands.ts'
import { readPdf, readSvg, widthUnder, type Sheet } from '../ruler.ts'
import { metres, millimetres, must, until, type BrowserStep } from '../step.ts'
import type { Visitor } from '../visitor.ts'

/** The villa is 14,90 m wide with its walls. At 1:50 this is 298 mm on paper. */
const WIDTH = { figure: '14,90', metres: 14.9, scale: 50 }
/** An A2 sheet, in millimetres. */
const SHEET = { width: 594, height: 420 }
/** What a good ruler shows, in millimetres. */
const PRECISION = 0.2

/** Inside sizes of rooms of the ground floor that no chain around the villa repeats. */
const INSIDE = ['4,90', '2,50', '8,45', '6,50', '2,95', '3,95', '1,425']
/** The cloakroom has no free line for its depth: the sheet says its two sizes under the plan. */
const BESIDE = ['Cotes intérieures sans place sur le plan', '2,35 × 1,375']

/** The width of the villa on a sheet, in millimetres, once it is checked. */
function measured(sheet: Sheet, kind: string): number {
  must(Math.abs(sheet.width - SHEET.width) < PRECISION && Math.abs(sheet.height - SHEET.height) < PRECISION, `the ${kind} is ${millimetres(sheet.width)} by ${millimetres(sheet.height)} instead of an A2 sheet`)
  const width = widthUnder(sheet, WIDTH.figure)
  const wanted = (WIDTH.metres * 1000) / WIDTH.scale
  must(Math.abs(width - wanted) < PRECISION, `on the ${kind} the villa is ${millimetres(width)} wide instead of ${millimetres(wanted)}: read at 1:${WIDTH.scale} it is ${metres((width * WIDTH.scale) / 1000)}`)
  return width
}

const exported = (visitor: Visitor, kind: 'PDF' | 'SVG' | 'PNG') => fileFrom(visitor, () => pressButton(visitor, kind))

async function openPlan(visitor: Visitor) {
  await open(visitor)
  await pressButton(visitor, 'Plans')
  await openDrawing(visitor, 'Plan RDC')
}

export const plans: BrowserStep[] = [
  {
    name: 'the exported plan has the right size at its scale', on: ['ipad', 'laptop', 'phone'], sharpness: 0, limit: 60,
    async run(visitor) {
      await openPlan(visitor)
      const svg = await exported(visitor, 'SVG')
      must(svg.name === "Villa d'exemple - Plan RDC.svg", `the file is called « ${svg.name} »`)
      const drawing = readSvg(svg.content.toString())
      const inSvg = measured(drawing, 'SVG')
      must(drawing.texts.some(({ text }) => text.includes(`1:${WIDTH.scale}`)), 'the sheet does not say its scale')
      const pages = readPdf((await exported(visitor, 'PDF')).content)
      must(pages.length === 1, `the PDF of one plan has ${pages.length} pages`)
      const inPdf = measured(pages[0]!, 'PDF')
      const { content } = await exported(visitor, 'PNG')
      // At 300 pixels per inch: 594 / 25,4 × 300 = 7016.
      must(content.readUInt32BE(16) === 7016 && content.readUInt32BE(20) === 4961, `the image is ${content.readUInt32BE(16)} × ${content.readUInt32BE(20)} pixels instead of 7016 × 4961`)
      return `14,90 m at 1:50: ${millimetres(inSvg)} in the SVG, ${millimetres(inPdf)} in the PDF`
    },
  },
  {
    name: 'the exported plan says the inside sizes of its rooms, and beside it those that have no place', on: ['ipad'], sharpness: 0, limit: 60,
    async run(visitor) {
      await openPlan(visitor)
      const written = readSvg((await exported(visitor, 'SVG')).content.toString()).texts.map(({ text }) => text)
      const missing = [...INSIDE, ...BESIDE].filter((text) => !written.includes(text))
      must(missing.length === 0, `the plan does not say ${missing.map((text) => `« ${text} »`).join(', ')}`)
      return `${INSIDE.length} sizes in the rooms, and the cloakroom under the plan`
    },
  },
  {
    name: 'the plan is enlarged where the hand is', on: ['ipad', 'laptop', 'phone'], sharpness: 0, limit: 40,
    async run(visitor) {
      await openPlan(visitor)
      const sheet = visitor.page.getByRole('img', { name: 'Plan RDC', exact: true })
      const before = await placeOf(sheet, 'The sheet')
      const [x, y] = [before.x + before.width * 0.4, before.y + before.height * 0.5]
      if (visitor.device === 'laptop') {
        await visitor.page.mouse.move(x, y)
        await visitor.page.mouse.wheel(0, -240)
      } else await fingers(visitor).drag([[x - 30, y], [x + 30, y]], [[x - 60, y], [x + 60, y]])
      const after = await until(() => placeOf(sheet, 'The sheet'), ({ width }) => width > before.width * 1.5, () => 'the plan does not become larger', 3000)
      const moved = Math.hypot((x - after.x) / after.width - 0.4, (y - after.y) / after.height - 0.5)
      must(moved < 0.02, 'the plan slips away from under the hand while it is enlarged')
      await pressButton(visitor, 'Voir la feuille entière')
      await until(() => placeOf(sheet, 'The sheet'), ({ width }) => Math.abs(width - before.width) < 2, () => '« Voir la feuille entière » does not show the whole sheet again', 3000)
    },
  },
  {
    name: 'another look of the drawings keeps their scale', on: ['ipad'], sharpness: 0, limit: 60,
    async run(visitor) {
      await openPlan(visitor)
      const style = button(visitor, 'Style des dessins')
      await needs(style, 'a style of drawings')
      const before = (await exported(visitor, 'SVG')).content.toString()
      await press(visitor, style, 'The button « Style des dessins »')
      const others = visitor.page.getByRole('group', { name: 'Styles prêts' }).locator('[aria-pressed="false"]')
      await press(visitor, others.first(), 'Another style')
      await pressButton(visitor, 'Retour aux dessins')
      const after = await until(async () => (await exported(visitor, 'SVG')).content.toString(), (svg) => svg !== before, () => 'the exported plan keeps its former look', 10_000)
      measured(readSvg(after), 'SVG in its new look')
    },
  },
  {
    name: 'the whole sheet is seen, with no button on it', on: ['ipad', 'laptop', 'phone'], sharpness: 0, limit: 40,
    async run(visitor) {
      await openPlan(visitor)
      await pressButton(visitor, 'Voir la feuille entière')
      const [sheet, buttons] = [visitor.page.getByRole('img', { name: 'Plan RDC', exact: true }), visitor.page.getByRole('group', { name: 'Zoom', exact: true })]
      const over = async () => {
        const [paper, zoom] = [await placeOf(sheet, 'The sheet'), await placeOf(buttons, 'The buttons of the zoom')]
        return Math.min(paper.x + paper.width - zoom.x, paper.y + paper.height - zoom.y)
      }
      await until(over, (most) => most <= 0, (most) => `the buttons cover ${Math.round(most)} pixels of the corner of the sheet, where the title block is`, 3000)
    },
  },
  {
    name: 'a drawing larger than its sheet stays in sight, and is not announced in the whole file', on: ['laptop'], sharpness: 0, limit: 60,
    async run(visitor) {
      await openPlan(visitor)
      await pressButton(visitor, 'Réglages du projet')
      await press(visitor, dialog(visitor).getByRole('button', { name: 'A4', exact: true }), 'The format A4')
      await press(visitor, dialog(visitor).getByRole('button', { name: 'Enregistrer' }), 'The button « Enregistrer »')
      // 14,90 m at 1:50 are 298 mm, more than an A4 sheet has.
      await see(visitor.page.getByText('Trop grand pour A4').first(), 'The words « Trop grand pour A4 »')
      await see(visitor.page.getByRole('img', { name: 'Plan RDC', exact: true }), 'The plan that is too large')
      await pressButton(visitor, 'Tout exporter')
      await see(dialog(visitor).getByText('Plan RDC : trop grand pour A4'), 'What the file will not hold')
      const words = (await dialog(visitor).innerText()).split('\n').find((line) => line.startsWith('Un PDF')) ?? ''
      must(!words.includes('plan'), `the window announces « ${words} », and no plan fits`)
      return words
    },
  },
]
