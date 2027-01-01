import { jsPDF } from 'jspdf'
import { describe, expect, test } from 'vitest'
import { planLines } from '../src/app/parts/plan-picture'
import { newSection } from '../src/app/panels/view-commands'
import type { SectionLine, Settings } from '../src/core/types'
import { elevationDrawing, pageOf, pagesPdf, pageSvg, planDrawing, sectionDrawing, space, type Drawing, type Page } from '../src/draw'
import { sampleVilla } from '../src/samples/villa'
import { createShaper } from '../src/shapes'
import { drawn, extent, missingOf, pdfPaths, pdfTexts, readPdf, svgPaths, textsOf, withSettings } from './draw-reading'
import { assembly, known, loop, storey, straight, wall } from './plan-building'

/** The whole villa is drawn many times: longer than usual on a busy machine. */
const SLOW = { timeout: 60_000 }

type Format = NonNullable<Settings['sheetFormat']>
const FORMATS: Format[] = ['A4', 'A3', 'A2', 'A1', 'A0']

/** A straight wall, 5.00 m long and 0.20 m thick, and another one at its end for a deep house. */
const house = (length = 5, depth = 0) => withSettings(storey([assembly('plain', 0.2)], [
  wall('wall', straight([0, 0], [length, 0]), 'plain'), ...(depth > 0 ? [wall('side', straight([0, 0], [0, depth]), 'plain')] : []),
].map((one) => ({ ...one, top: { level: 'level', offset: known(2.5) } }))))
const project = house()
const plan = drawn(planDrawing(project, 'ground'))
const page = drawn(pageOf(project, plan))
/** The same drawing with other notes. */
const asking = (notes: string[]): Drawing => {
  const { printed: _, ...own } = plan
  return { ...own, notes }
}

describe('real sizes', () => {
  // 5.00 m × 1000 / 50 = 100 mm, and 0.20 m × 1000 / 50 = 4 mm.
  test('a wall of 5 m is 100 mm long at 1:50 in the SVG file', async () => {
    const svg = await pageSvg(page)
    expect(svg).toMatch(/^<svg [^>]*width="420mm" height="297mm" viewBox="0 0 420 297"/)
    const { left, right, bottom, top } = extent(svgPaths(svg, 'cut').flat())
    expect(right - left).toBeCloseTo(100, 4)
    expect(top - bottom).toBeCloseTo(4, 4)
  })

  test('and in the PDF file, on a sheet of the right size', async () => {
    const { pages, sizes } = readPdf(await pagesPdf([page, page]))
    expect(pages).toHaveLength(2)
    expect(sizes[0]![0]).toBeCloseTo(420, 1)
    expect(sizes[0]![1]).toBeCloseTo(297, 1)
    // The wall is the only shape that is 4 mm high.
    const outline = pdfPaths(pages[0]!).map(extent).find(({ bottom, top }) => Math.abs(top - bottom - 4) < 0.01)!
    expect(outline.right - outline.left).toBeCloseTo(100, 2)
  })

  // The column of an A3 sheet leaves 66 mm: four parts of 0.50 m, so 2 m on 40 mm.
  test('the scale bar is as long as what it says', async () => {
    const parts = svgPaths(await pageSvg(page), 'frame').filter((path) => path.length === 4 && extent(path).top - extent(path).bottom < 3)
    const { left, right } = extent(parts.flat())
    expect(right - left).toBeCloseTo(40, 4)
    expect(textsOf(page.marks, 'text')).toEqual(expect.arrayContaining(['0', '0,5', '1', '1,5', '2 m']))
  })
})

describe('the sheet', () => {
  test('French letters, m² and Ø are kept in both files', async () => {
    const text = "Hôtel d'été à Ypérac : 12,50 m², Ø 80, cœur, façade « nord »"
    const titled = drawn(pageOf(withSettings(project, { titleBlock: { project: text, client: '', author: '' } }), plan))
    expect((await pageSvg(titled)).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')).toContain(text)
    const [content] = readPdf(await pagesPdf([titled])).pages
    expect(pdfTexts(content!).join(' ')).toContain(text)
  })

  test('the title block, the scale and the north are on a plan', () => {
    expect(textsOf(page.marks)).toEqual(expect.arrayContaining(['Maison inventée', 'Client inventé', 'Architecte inventée', 'Plan Ground floor', 'Échelle 1:50 · A3', 'N']))
  })

  test('without a north, the plan has no arrow and asks for it', () => {
    const texts = textsOf(drawn(pageOf(withSettings(project, { north: { status: 'unknown' } }), plan)).marks)
    expect(texts).not.toContain('N')
    expect(texts.join(' ')).toContain('Quelle est la direction du nord ?')
  })

  test('a missing format or title block is asked for', () => {
    expect(missingOf(pageOf(withSettings(project, { sheetFormat: null, titleBlock: null }), plan))).toEqual([
      'Choisissez le format des feuilles.', 'Complétez le cartouche : projet, client et auteur.',
    ])
  })

  test('a drawing that is too large is refused, and the advice works', () => {
    // 20 m at 1:50 are 400 mm without the dimensions. An A3 sheet leaves 420 - 2 × 8 - 78 - 2 × 5 = 316 mm, and 297 - 104 = 193 mm when it is upright.
    const long = house(20)
    const large = drawn(planDrawing(long, 'ground'))
    const [sentence, ...others] = missingOf(pageOf(long, large))
    expect(others).toEqual([])
    expect(sentence).toMatch(/une feuille A3 laisse 316 × 271 mm, ou 193 × 394 mm en portrait\. Choisissez le format A2 ou l'échelle 1:100\.$/)
    expect(missingOf(pageOf(withSettings(long, { sheetFormat: 'A2' }), large))).toEqual([])
    const smaller = withSettings(long, { scales: { plan: 100, section: null, elevation: null } })
    expect(missingOf(pageOf(smaller, drawn(planDrawing(smaller, 'ground'))))).toEqual([])
  })

  test('when only large letters push a drawing off its sheet, that is said first', () => {
    // 14.20 m at 1:50 are 284 mm, of the 316 mm of an A3. Letters twice as large push the rows of dimensions further out.
    const twice = withSettings(house(14.2, 3), { style: { texts: 2 } })
    const large = drawn(planDrawing(twice, 'ground'))
    const refused = pageOf(twice, large)
    expect(missingOf(refused)[0]).toMatch(/ Choisissez des textes plus petits, le format A2 ou l'échelle 1:100\.$/)
    const usual = withSettings(twice, { style: {} })
    expect(missingOf(pageOf(usual, drawn(planDrawing(usual, 'ground'))))).toEqual([])
    // The drawing is there to be seen, with 5 mm around it.
    if (!('tooLarge' in refused)) throw new Error('It fits')
    const { page } = refused.tooLarge
    expect([page.width, page.height]).toEqual([large.width + 10, large.height + 10])
    expect(textsOf(page.marks)).toEqual(textsOf(large.marks))
  })

  test('a deep and narrow house stands on an upright sheet', async () => {
    // 6 m × 15 m at 1:50 are 120 × 300 mm: too high for a lying A3 (271 mm), not for an upright one (193 × 394 mm).
    const deep = house(6, 15)
    const plan = drawn(planDrawing(deep, 'ground'))
    expect(plan.height).toBeGreaterThan(300)
    const page = drawn(pageOf(deep, plan))
    expect([page.width, page.height]).toEqual([297, 420])
    // The whole drawing is between the frame, 8 mm from the edge, and the column of 78 mm.
    const { left, right, bottom, top } = extent(svgPaths(await pageSvg(page), 'cut').flat())
    expect([left > 8, right < 297 - 8 - 78, bottom > 8, top < 420 - 8]).toEqual([true, true, true, true])
    const { sizes: [size] } = readPdf(await pagesPdf([page]))
    expect(size!.map(Math.round)).toEqual([297, 420])
  })

  test('a new section never takes the plans off their sheet: its marks come closer when there is no room further out', () => {
    // 14 m at 1:50 are 280 mm. An A2 sheet leaves 420 - 2 x 10 - 2 x 5 = 390 mm: 55 mm on each side, for the dimensions and the marks.
    const walls = loop([[0, 0], [8, 0], [8, 14], [0, 14]], 'plain').map((one) => ({ ...one, top: { level: 'level', offset: known(2.5) } }))
    const tall = withSettings(storey([assembly('plain', 0.2)], walls), { sheetFormat: 'A2' })
    const lines = planLines(tall, 'ground')!
    const cut = (longer: number): Drawing => {
      const { entry } = newSection(tall, 'new', lines, true) as unknown as { entry: SectionLine }
      const section = { ...entry, name: 'Coupe AA', from: [entry.from[0], entry.from[1] - longer], to: [entry.to[0], entry.to[1] + longer] } as const
      return drawn(planDrawing({ ...tall, sections: { new: section } }, 'ground'))
    }
    // As it is added, and with both ends pulled 5 m further, which alone would be (14 + 2 x 2.4 + 2 x 5) x 20 = 576 mm.
    for (const plan of [cut(0), cut(5)]) {
      expect(plan.height).toBeLessThanOrEqual(390.001)
      expect(missingOf(pageOf(tall, plan))).toEqual([])
      const names = plan.marks.flatMap((mark) => (mark.kind === 'text' && mark.ink === 'mark' ? [(mark.at[1] - plan.origin[1]) / 20] : []))
      expect(names).toHaveLength(2)
      // The letters stand outside of the building, one at each end.
      expect(Math.min(...names)).toBeLessThan(-0.1)
      expect(Math.max(...names)).toBeGreaterThan(14.1)
    }
  })

  describe('the advice for a drawing of the villa that is too large', SLOW, () => {
    const villa = sampleVilla()
    const at = (scale: number, sheetFormat: Format) => ({ ...villa, settings: { ...villa.settings, sheetFormat, scales: { plan: scale, section: scale, elevation: scale } } })
    const shaper = createShaper().then((one) => {
      one.update(villa)
      return one
    })

    // Dimensions and names do not shrink with the building, so only the drawing itself tells whether it fits.
    test.each<['plan' | 'section' | 'elevation', number, Format]>([
      ['plan', 10, 'A1'], ['plan', 10, 'A3'], ['plan', 10, 'A4'], ['plan', 20, 'A2'], ['plan', 20, 'A3'],
      ['section', 10, 'A4'], ['section', 20, 'A4'], ['section', 50, 'A4'],
      ['elevation', 10, 'A4'], ['elevation', 20, 'A4'], ['elevation', 50, 'A4'],
    ])('%s at 1:%i on %s: it names the smallest format and the first scale that fit', async (kind, scale, format) => {
      const shapes = (await shaper).all()
      const make = (other: number) => {
        const project = at(other, format)
        return drawn(kind === 'plan' ? planDrawing(project, 'ground') : kind === 'section' ? sectionDrawing(project, 'A', shapes) : elevationDrawing(project, 'south', shapes))
      }
      const fits = ({ width, height }: Drawing, on: Format) => { return (['lying', 'upright'] as const).some((turn) => { const [across, up] = space(on, 'right', turn); return width <= across && height <= up }) }
      const nextFormat = FORMATS.find((on) => fits(make(scale), on))
      const nextScale = [20, 50, 100, 200, 250, 500].find((other) => other > scale && fits(make(other), format))
      const advice = [...(nextFormat ? [`le format ${nextFormat}`] : []), `l'échelle 1:${nextScale}`].join(' ou ')
      expect(missingOf(pageOf(at(scale, format), make(scale)))).toEqual([expect.stringMatching(new RegExp(`\\. Choisissez ${advice}\\.$`))])
    })

    test('when no format and no scale is enough alone, both are named', () => {
      // 100 m at 1:500 are 200 mm, and an A4 sheet leaves 213 mm for them and their dimensions. At 1:100 they are 1000 mm, for 1025 mm on an A0 sheet.
      const long = withSettings(house(100), { sheetFormat: 'A4', scales: { plan: 20, section: null, elevation: null } })
      expect(missingOf(pageOf(long, drawn(planDrawing(long, 'ground'))))[0]).toMatch(/\. Choisissez l'échelle 1:100 et le format A0\.$/)
    })
  })

  describe('texts of the title block', () => {
    /** The right edge of the column is 8 + 6 mm from the edge of an A3 sheet. */
    const widthLeft = 78 - 2 * 6
    /** Measured by the library that writes the PDF, in millimetres. */
    const fonts = new jsPDF().setFont('helvetica', 'bold')
    const boldWidth = (text: string, size: number) => fonts.getStringUnitWidth(text) * size
    const titled = (title: string, name = 'Maison inventée') => drawn(pageOf(withSettings(project, { titleBlock: { project: name, client: '', author: '' } }), { ...plan, title }))
    const rowsOf = ({ marks }: Page, size?: number) => marks.flatMap((mark) => (mark.kind === 'text' && mark.strong && mark.align === 'left' && (!size || mark.size === size) ? [mark] : []))

    test.each([
      ["Plan d'aménagement de la bibliothèque-médiathèque communautaire", 'Réhabilitation-extension du conservatoire intercommunal'],
      // 67.1 mm wide in bold letters, and 64.3 mm in ordinary ones, for a column of 66 mm.
      ['Plan Rez-de-chaussée', 'Maison des associations et des arts'],
      ['Anticonstitutionnellement-interdépartementalisation', 'Hôtel'.repeat(20)],
    ])('a long title stays in its column: %s', (title, name) => {
      const page = titled(title, name)
      for (const { text, size } of rowsOf(page)) expect(boldWidth(text, size), text).toBeLessThanOrEqual(widthLeft + 0.1)
      const written = rowsOf(page).map(({ text }) => text).join('').replaceAll(' ', '')
      expect(written).toContain(title.replaceAll(' ', ''))
      expect(written).toContain(name.replaceAll(' ', ''))
      // Nothing goes below the frame, which is 8 mm from the edge of the sheet.
      expect(Math.min(...page.marks.flatMap((mark) => (mark.kind === 'text' ? [mark.at[1]] : [])))).toBeGreaterThan(8)
    })

    test('a line never ends after « nor starts with » ? : or ;', () => {
      const note = 'Quelle est la hauteur, en mètres, du mur « Façade sud en retrait » : celle du plan « RDC » ou celle de la coupe « AA » ?'
      for (let from = 0; from < 40; from++) {
        const rows = textsOf(drawn(pageOf(project, asking([`${'x'.repeat(from)} ${note}`]))).marks, 'incomplete')
        for (const row of rows) expect(row).not.toMatch(/«$|^[»?:;]/)
      }
    })
  })

  test('names of other countries are written as they are typed, in both files, whatever the font', async () => {
    const [client, author] = ['Владимир & Łukasz Ćwik', 'Ελένη Nguyễn, façade ≥ 3 m']
    for (const style of [{}, { font: 'hand' as const }]) {
      const page = drawn(pageOf(withSettings(project, { titleBlock: { project: 'Maison', client, author }, style }), plan))
      const inPdf = pdfTexts(readPdf(await pagesPdf([page])).pages[0]!).join(' ')
      const inSvg = (await pageSvg(page)).replaceAll('&amp;', '&')
      for (const file of [inPdf, inSvg]) {
        expect(file).toContain(client)
        expect(file).toContain(author)
        expect(file).not.toContain("ne s'imprime pas")
      }
    }
  })

  test('letters that no font of the app has are never lost in silence', async () => {
    const page = drawn(pageOf(withSettings(project, { titleBlock: { project: 'Maison', client: '東京 & Co', author: '' } }), plan))
    const inPdf = pdfTexts(readPdf(await pagesPdf([page])).pages[0]!).join(' ')
    const inSvg = (await pageSvg(page)).replace(/<title>.*<\/title>/, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').replaceAll('&gt;', '>').replaceAll('&amp;', '&')
    for (const file of [inPdf, inSvg]) {
      expect(file).toContain('?? & Co')
      expect(file).toContain("remplace une lettre qui ne s'imprime pas")
    }
  })

  test('every open question is printed', () => {
    const notes = ["Quelle est l'épaisseur du mur « Refend » ?", 'À quelle hauteur se trouve le niveau « Toiture » ?']
    const printed = textsOf(drawn(pageOf(project, asking(notes))).marks, 'incomplete').filter((text) => text !== '·').join(' ')
    for (const note of notes) expect(printed).toContain(note)
  })

  test('many questions stay on the sheet, and those that have no place are counted', () => {
    const notes = Array.from({ length: 200 }, (_, i) => `Question inventée numéro ${i + 1}, assez longue pour prendre plus d'une ligne dans la colonne ?`)
    const { marks } = drawn(pageOf(project, asking(notes)))
    const texts = marks.flatMap((mark) => (mark.kind === 'text' && mark.ink === 'incomplete' ? [mark] : []))
    // Five in full, and 200 − 5 = 195 in one line.
    expect(texts.filter(({ text }) => text.startsWith('Question'))).toHaveLength(5)
    expect(texts.at(-1)!.text).toBe("… et 195 autres points, à lire dans l'application.")
    expect(texts[0]!.text).toBe('À compléter : 200 points')
    expect(Math.min(...texts.map(({ at }) => at[1]))).toBeGreaterThan(8)
  })
})
