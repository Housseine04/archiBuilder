import { expect, describe, test } from 'vitest'
import type { DrawingStyle, Settings } from '../src/core'
import { READY } from '../src/app/plans/styles'
import { missingForSheets, pageOf, pagesPdf, pageSvg, picturePage, planDrawing, space, type Page } from '../src/draw'
import { filesOf, lettersOf } from '../src/draw/fonts'
import { boxOf } from '../src/draw/paper'
import { printable, textWidth } from '../src/draw/text'
import { sampleVilla } from '../src/samples/villa'
import { collisions } from './draw-collisions'
import { drawn, readPdf, svgPaths, textsOf } from './draw-reading'

/** A style on the sheets: the title block, and the letters in the files. */

/** The whole villa is drawn many times: longer than usual on a busy machine. */
const SLOW = { timeout: 60_000 }

type Format = NonNullable<Settings['sheetFormat']>
const FORMATS: Format[] = ['A4', 'A3', 'A2', 'A1', 'A0']
const FONTS = ['serif', 'narrow', 'hand'] as const
const PLACES = ['right', 'bottom', 'corner'] as const
/** One pixel, twice as wide as high: only its header is read. */
const LOGO = `data:image/png;base64,${Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]), Buffer.from('IHDR'), Buffer.from([0, 0, 0, 200, 0, 0, 0, 100, 8, 2, 0, 0, 0, 0, 0, 0, 0]),
]).toString('base64')}`
const LINES = [{ label: 'Phase', text: 'Avant-projet' }, { label: 'Date', text: '12 janvier 2027' }, { label: 'Numéro de la feuille', text: '04' }]

const villa = sampleVilla()
const withStyle = (style: DrawingStyle, sheetFormat: Format = 'A3', scale = 200) =>
  ({ ...villa, settings: { ...villa.settings, sheetFormat, scales: { plan: scale, section: scale, elevation: scale }, style } })
const pageFor = (style: DrawingStyle, format?: Format, scale?: number): Page => {
  const project = withStyle(style, format, scale)
  return drawn(pageOf(project, drawn(planDrawing(project, 'first'))))
}

describe('the title block', SLOW, () => {
  /** An address and a company with long names, in a band that is 40 mm high on an A4. */
  const LONG = { lines: [{ label: 'Adresse du chantier', text: '12 bis, rue des Peupliers inventés, 7e étage, porte de gauche au fond' }, { label: 'Phase', text: 'Avant-projet définitif' }] }
  test.each(PLACES.flatMap((place) => (['A4', 'A3'] as const).map((format) => [place, format] as const)))('%s on %s: nothing at 1:200 is smaller than 1.8 mm, which one can still read', (place, format) => {
    const texts = pageFor({ block: { place, ...LONG } }, format).marks.flatMap((mark) => (mark.kind === 'text' ? [mark] : []))
    expect(texts.filter(({ size }) => size < 1.8 - 1e-9).map(({ text, size }) => `${text} ${size}`)).toEqual([])
  })

  test.each(PLACES.flatMap((place) => FORMATS.map((format) => [place, format] as const)))('%s on %s: all of it is readable and inside the sheet', (place, format) => {
    for (const style of [{}, { texts: 2, font: 'hand' }, { texts: 0.5, font: 'narrow' }] satisfies DrawingStyle[]) {
      const page = pageFor({ ...style, block: { place, logo: LOGO, lines: LINES } }, format, format === 'A4' ? 500 : 200)
      const texts = textsOf(page.marks).join(' ')
      for (const text of ["Villa d'exemple", "Architecte d'exemple", 'Avant-projet', '12 janvier 2027', '04', 'Plan R+1']) expect(texts).toContain(text)
      const { minX, minY, maxX, maxY } = boxOf(page.marks)
      expect(Math.min(minX, minY, page.width - maxX, page.height - maxY)).toBeGreaterThan(5)
      expect(collisions(page, style.texts), `${JSON.stringify(style)}`).toEqual([])
      // 200 × 100 pixels: twice as wide as high on paper too.
      const { at: [x, y], width, height } = page.logo!
      expect(width / height).toBeCloseTo(2)
      expect(Math.min(x, y, page.width - x - width, page.height - y - height)).toBeGreaterThan(5)
    }
  })

  test('a line without a text is not printed', () => {
    expect(textsOf(pageFor({ block: { lines: [{ label: 'Phase', text: '' }, { label: 'Date', text: 'mars' }] } }).marks)).not.toContain('Phase')
  })

  test('the north and the scale bar can be left out', () => {
    expect(textsOf(pageFor({}).marks)).toEqual(expect.arrayContaining(['N', '0']))
    const texts = textsOf(pageFor({ hides: ['north', 'scale-bar'] }).marks)
    expect(texts).not.toContain('N')
    expect(texts).not.toContain('0')
    expect(texts.join(' ')).toContain('Échelle 1:200')
  })

  test('a band at the bottom leaves a wider and lower place than a column', () => {
    // A3: 420 - 2 × 8 - 2 × 5 = 394 mm wide without a column, and 297 - 26 - 46 = 225 mm high above the band.
    expect(space('A3', 'bottom')).toEqual([394, 225])
    expect(space('A3')).toEqual([316, 271])
    const project = withStyle({ block: { place: 'bottom' } })
    expect(missingForSheets(project.settings)).toEqual([])
    const { picture } = picturePage(project, { title: 'Vue', notes: [], jpeg: new Uint8Array(), width: 394, height: 200 })!
    expect(picture.width).toBeCloseTo(394)
    expect(picture.at[1]).toBeGreaterThan(8 + 46)
  })
})

describe('the fonts', SLOW, () => {
  test.each(FONTS)('%s: the widths written in the app are those of the files, accents included', async (font) => {
    const files = await filesOf(font)
    for (const [file, strong] of [[files.regular, false], [files.strong, true]] as const) {
      const { perSize, glyph } = lettersOf(file)
      for (const letter of 'AZaz059 ,.:+±²m°àâçéèêëîïôöùûüÿœŒÉÀÇÊÈ«»’–Øø×·…€') {
        const { width, path } = glyph(letter)
        expect(textWidth(letter, 1000, { strong, font }), `${letter} ${strong}`).toBeCloseTo((width * 1000) / perSize, -0.3)
        if (letter !== ' ') expect(path, letter).not.toBe('')
        expect(printable(letter).isComplete).toBe(true)
      }
    }
  })

  test.each(FONTS)('%s: the SVG file carries its letters, and the PDF file its font', async (font) => {
    const page = pageFor({ font })
    const svg = await pageSvg(page)
    expect(svg).not.toContain('<text')
    // The m of every m² is drawn once, and used for each of them.
    const letter = `${font}-regular-${'m'.charCodeAt(0)}"`
    expect(svg.split(`<path id="${letter}`)).toHaveLength(2)
    expect(svg.split(`<use href="#${letter}`).length).toBeGreaterThan(8)
    expect(svg).toContain("aria-label=\"Architecte d'exemple\"")
    const pdf = Buffer.from(await pagesPdf([page])).toString('latin1')
    expect(pdf.match(/\/FontFile2/g)).toHaveLength(2)
    expect(pdf).toContain(`/BaseFont /${font}`)
  })

  test('the usual font: its widths are those of its files, for every letter that it has', async () => {
    const files = await filesOf('sans')
    for (const [file, strong] of [[files.regular, false], [files.strong, true]] as const) {
      const { perSize, glyph } = lettersOf(file)
      for (const letter of 'AZaz059 ,.:+²°àçéœŒ«»’–€ŁłĆćĐőșěΑΩλАЯяґễ≥→') {
        expect(textWidth(letter, 1000, { strong }), `${letter} ${strong}`).toBeCloseTo((glyph(letter).width * 1000) / perSize, -0.3)
      }
    }
  })

  test('the usual font is in the PDF file too, and the SVG file leaves it to the screen', async () => {
    const svg = await pageSvg(pageFor({ texts: 1.2 }))
    expect(svg).toContain('<text')
    expect(svg).not.toContain('<defs>')
    const pdf = Buffer.from(await pagesPdf([pageFor({ texts: 1.2 })])).toString('latin1')
    expect(pdf.match(/\/FontFile2/g)).toHaveLength(2)
    // Without a file, a font is of this kind: the printer looks for it, and puts another one in its place.
    expect(pdf).not.toContain('/Subtype /Type1')
  })
})

describe('the files', SLOW, () => {
  const widths = (svg: string, ink: string) => Number(svg.match(new RegExp(`<g id="${ink}">[\\s\\S]*?stroke-width="([\\d.]+)"`))![1])

  test('lines half as wide are half as wide in both files', async () => {
    const [usual, thin] = [pageFor({}), pageFor({ lines: 0.5 })]
    const [a, b] = [await pageSvg(usual), await pageSvg(thin)]
    expect(widths(b, 'cut')).toBeCloseTo(widths(a, 'cut') / 2)
    expect(svgPaths(b, 'cut')).toEqual(svgPaths(a, 'cut'))
    const widest = async (page: Page) => Math.max(...[...readPdf(await pagesPdf([page])).pages[0]!.matchAll(/([\d.]+) w\b/g)].map(([, width]) => Number(width)))
    expect(await widest(thin)).toBeCloseTo((await widest(usual)) / 2, 2)
  })

  test('no ready style draws a line that breaks up in print: 0.1 mm at least', async () => {
    for (const manner of [{}, ...READY.map((one) => one.manner)]) {
      const all = [...(await pageSvg(pageFor(manner))).matchAll(/stroke-width="([\d.]+)"/g)].map(([, width]) => Number(width))
      expect(Math.min(...all)).toBeGreaterThanOrEqual(0.1)
    }
  })

  test('the logo is in the SVG file, where the title block has left its place', async () => {
    const svg = await pageSvg(pageFor({ block: { place: 'corner', logo: LOGO } }))
    expect(svg.match(/<image /g)).toHaveLength(1)
    expect(svg).toContain(`href="${LOGO}"`)
  })
})
