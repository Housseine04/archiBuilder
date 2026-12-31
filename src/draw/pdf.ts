import type { jsPDF } from 'jspdf'
import { INKS, PENS, type Pen } from './pens'
import { textWidth } from './text'
import type { Mark, Page, PicturePage, Spot } from './types'

/** Distance of the control points of a quarter circle, compared with its radius. */
const curve = (degrees: number) => (4 / 3) * Math.tan((degrees * Math.PI) / 720)

/** Pages in real millimetres, drawn with lines and letters. The library is loaded only when a PDF is asked for. */
export async function pagesPdf(pages: ReadonlyArray<Page | PicturePage>): Promise<Uint8Array> {
  const [first] = pages
  if (!first) throw new Error('A PDF needs at least one page')
  const { jsPDF: Document } = await import('jspdf')
  const sizeOf = ({ width, height }: Page) => ({ format: [width, height] as [number, number], orientation: width >= height ? 'landscape' as const : 'portrait' as const })
  const pdf = new Document({ unit: 'mm', compress: true, putOnlyUsedFonts: true, ...sizeOf(first) })
  pdf.setProperties({ title: first.title })
  pages.forEach((page, i) => {
    if (i > 0) pdf.addPage(sizeOf(page).format, sizeOf(page).orientation)
    if ('picture' in page) {
      const { jpeg, at: [x, y], width, height } = page.picture
      pdf.addImage(jpeg, 'JPEG', x, page.height - y - height, width, height)
    }
    for (const ink of INKS) {
      const own = page.marks.filter((mark) => mark.ink === ink)
      if (own.length > 0) drawAll(pdf, own, PENS[ink], page.height)
    }
  })
  return new Uint8Array(pdf.output('arraybuffer'))
}

function drawAll(pdf: jsPDF, marks: readonly Mark[], pen: Pen, height: number): void {
  const down = ([x, y]: Spot): Spot => [x, height - y]
  const follow = (points: readonly Spot[], closed: boolean) => {
    points.map(down).forEach(([x, y], i) => { if (i === 0) pdf.moveTo(x, y); else pdf.lineTo(x, y) })
    if (closed) pdf.close()
  }
  pdf.setLineWidth(pen.width)
  pdf.setDrawColor(pen.colour)
  pdf.setLineDashPattern([...(pen.dash ?? [])], 0)
  pdf.setLineCap(pen.dash ? 'butt' : 'round')
  pdf.setLineJoin(pen.width >= PENS.cut.width ? 'miter' : 'round')
  // The same order as in the SVG: fills, then lines, then letters.
  for (const mark of marks) {
    if (mark.kind !== 'area') continue
    pdf.setFillColor(mark.colour ?? pen.fill ?? pen.colour)
    for (const ring of mark.rings) follow(ring, true)
    pdf.fillEvenOdd()
  }
  for (const mark of marks) {
    if (mark.kind === 'line') follow(mark.points, mark.closed)
    else if (mark.kind === 'arc') followArc(pdf, mark, down)
    else continue
    pdf.stroke()
  }
  pdf.setTextColor(pen.colour)
  for (const mark of marks) {
    if (mark.kind !== 'text') continue
    const { at, text, size, align, turned = 0, strong } = mark
    pdf.setFont('helvetica', strong ? 'bold' : 'normal')
    pdf.setFontSize(size * pdf.internal.scaleFactor)
    const back = align === 'left' ? 0 : textWidth(text, size, strong) / (align === 'right' ? 1 : 2)
    const angle = (turned * Math.PI) / 180
    const [x, y] = down([at[0] - back * Math.cos(angle), at[1] - back * Math.sin(angle)])
    pdf.text(text, x, y, { angle: turned, baseline: 'alphabetic' })
  }
}

function followArc(pdf: jsPDF, { centre, radius, from, to }: Extract<Mark, { kind: 'arc' }>, down: (spot: Spot) => Spot): void {
  const at = (degrees: number, along: number): Spot => {
    const angle = (degrees * Math.PI) / 180
    return down([
      centre[0] + radius * (Math.cos(angle) - along * Math.sin(angle)),
      centre[1] + radius * (Math.sin(angle) + along * Math.cos(angle)),
    ])
  }
  const parts = Math.max(1, Math.ceil((to - from) / 90))
  const step = (to - from) / parts
  pdf.moveTo(...at(from, 0))
  for (let i = 0; i < parts; i++) {
    const [start, end] = [from + i * step, from + (i + 1) * step]
    pdf.curveTo(...at(start, curve(step)), ...at(end, -curve(step)), ...at(end, 0))
  }
}
