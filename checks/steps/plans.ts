import { button, fileFrom, needs, open, openDrawing, press, pressButton, see } from '../app.ts'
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
      const style = button(visitor, /^(Style|Aspect|Présentation)( des (dessins|plans|feuilles))?$/)
      await needs(style, 'a style of drawings')
      const before = (await exported(visitor, 'SVG')).content.toString()
      await press(visitor, style, 'The style of the drawings')
      const others = visitor.page.getByRole('dialog').or(visitor.page.getByRole('complementary')).locator('[aria-pressed="false"], [role="radio"][aria-checked="false"]')
      await see(others, 'Another style to choose')
      await press(visitor, others.first(), 'Another style')
      const save = button(visitor, /^(Enregistrer|Appliquer|Fermer)$/).first()
      if (await save.isVisible()) await press(visitor, save, 'The button that keeps the style')
      const after = await until(async () => (await exported(visitor, 'SVG')).content.toString(), (svg) => svg !== before, () => 'the exported plan keeps its former look', 10_000)
      measured(readSvg(after), 'SVG in its new look')
    },
  },
]
