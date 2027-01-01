import { deflateSync } from 'node:zlib'
import { expect, test } from 'vitest'
import { readPdf, readSvg, widthUnder } from '../checks/ruler'

/** Two walls whose outside faces are 4,00 m apart, under a dimension line that goes 1 mm past them. At 1:50 they are 4000 / 50 = 80 mm apart. */
const plan = (right: number) => ({
  walls: [[[20, 30], [24, 30], [24, 60], [20, 60]], [[right, 30], [right - 4, 30], [right - 4, 60], [right, 60]]],
  line: [[19, 80], [right + 1, 80]],
  text: [(20 + right) / 2, 79],
}) as const

const svgOf = ({ walls, line, text }: ReturnType<typeof plan>) => `<svg xmlns="http://www.w3.org/2000/svg" width="297mm" height="210mm" viewBox="0 0 297 210">
${walls.map((ring) => `<path d="M${ring.map((spot) => spot.join(' ')).join('L')}Z"/>`).join('\n')}
<path d="M${line.map((spot) => spot.join(' ')).join('L')}"/>
<text x="${text[0]}" y="${text[1]}" font-size="2.5">4,00</text></svg>`

/** The same in points of 1/72 inch: 1 mm is 72 / 25,4 = 2,8346 points. */
function pdfOf({ walls, line, text }: ReturnType<typeof plan>): Buffer {
  const at = ([x, y]: readonly [number, number]) => `${(x * 72) / 25.4} ${((210 - y) * 72) / 25.4}`
  const path = (spots: readonly (readonly [number, number])[], end: string) => [...spots.map((spot, i) => `${at(spot)} ${i === 0 ? 'm' : 'l'}`), end].join('\n')
  const body = deflateSync([...walls.map((ring) => path(ring, 'h\nf')), path(line, 'S'), `BT\n${at(text)} Td\n(4,00) Tj\nET`].join('\n'))
  return Buffer.concat([
    Buffer.from(`%PDF-1.3\n3 0 obj\n<</Type /Page\n/MediaBox [0 0 ${(297 * 72) / 25.4} ${(210 * 72) / 25.4}]\n/Contents 4 0 R\n>>\nendobj\n4 0 obj\n<<\n/Length ${body.length}\n/Filter /FlateDecode\n>>\nstream\n`),
    body, Buffer.from('\nendstream\nendobj\n'),
  ])
}

test('the ruler goes from wall to wall, and not to the ends of the line', () => {
  expect(widthUnder(readSvg(svgOf(plan(100))), '4,00')).toBeCloseTo(80, 3)
  const [page] = readPdf(pdfOf(plan(100)))
  expect(page!.width).toBeCloseTo(297, 3)
  expect(widthUnder(page!, '4,00')).toBeCloseTo(80, 3)
})

test('a drawing at another scale than it says is measured as it is', () => {
  // The same walls at 1:48: 4000 / 48 = 83,3 mm.
  expect(widthUnder(readSvg(svgOf(plan(103.3333))), '4,00')).toBeCloseTo(83.333, 3)
})

test('a figure that is absent, or that measures no wall, is told', () => {
  const sheet = readSvg(svgOf(plan(100)))
  expect(() => widthUnder(sheet, '5,00')).toThrow('« 5,00 » is not on the sheet')
  expect(() => widthUnder({ ...sheet, lines: sheet.lines.filter(({ from, to }) => from[0] !== to[0]) }, '4,00')).toThrow('does not go from wall to wall')
})
