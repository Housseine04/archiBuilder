import { INKS, PENS, type Pen } from './pens'
import type { Ink, Mark, Page, Spot } from './types'

/** Helvetica in the PDF. The other fonts have letters of the same width. */
const FONT = "Helvetica, Arial, 'Liberation Sans', sans-serif"

/** A page as an SVG file in real millimetres, with one group for each kind of line. */
export function pageSvg({ title, width, height, marks }: Page): string {
  const [w, h] = [number(width), number(height)]
  const place = ([x, y]: Spot) => `${number(x)} ${number(height - y)}`
  const groups = INKS.flatMap((ink) => {
    const own = marks.filter((mark) => mark.ink === ink)
    if (own.length === 0) return []
    const pen = PENS[ink]
    const [fills, lines, texts] = [own.filter(({ kind }) => kind === 'area'), own.filter(({ kind }) => kind === 'line' || kind === 'arc'), own.filter(({ kind }) => kind === 'text')]
    const drawn = (list: Mark[]) => list.map((mark) => shape(mark, pen, place)).join('\n')
    return [`<g id="${ink}">\n${[
      ...(fills.length > 0 ? [`<g fill="${pen.fill ?? pen.colour}" fill-rule="evenodd">\n${drawn(fills)}\n</g>`] : []),
      ...(lines.length > 0 ? [`<g ${stroke(ink, pen)}>\n${drawn(lines)}\n</g>`] : []),
      ...(texts.length > 0 ? [`<g fill="${pen.colour}" font-family="${FONT}">\n${drawn(texts)}\n</g>`] : []),
    ].join('\n')}\n</g>`]
  })
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}">`,
    `<title>${escaped(title)}</title>`,
    `<rect width="${w}" height="${h}" fill="#ffffff"/>`,
    ...groups,
    '</svg>',
  ].join('\n')
}

const stroke = (ink: Ink, { width, colour, dash }: Pen) =>
  `fill="none" stroke="${colour}" stroke-width="${width}" stroke-linejoin="${ink === 'cut' ? 'miter' : 'round'}"${dash ? ` stroke-dasharray="${dash.join(' ')}"` : ' stroke-linecap="round"'}`

function shape(mark: Mark, pen: Pen, place: (spot: Spot) => string): string {
  const path = (points: Spot[], closed: boolean) => `M${points.map(place).join('L')}${closed ? 'Z' : ''}`
  switch (mark.kind) {
    case 'line': return `<path d="${path(mark.points, mark.closed)}"/>`
    case 'area': {
      const colour = mark.colour && mark.colour !== pen.fill ? ` fill="${mark.colour}"` : ''
      return `<path d="${mark.rings.map((ring) => path(ring, true)).join('')}"${colour}/>`
    }
    case 'arc': {
      const { centre, radius, from, to } = mark
      const r = number(radius)
      if (to - from >= 360) {
        const [cx, cy] = place(centre).split(' ')
        return `<circle cx="${cx}" cy="${cy}" r="${r}"/>`
      }
      const at = (degrees: number): Spot => {
        const angle = (degrees * Math.PI) / 180
        return [centre[0] + radius * Math.cos(angle), centre[1] + radius * Math.sin(angle)]
      }
      return `<path d="M${place(at(from))}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 0 ${place(at(to))}"/>`
    }
    case 'text': {
      const { at, text, size, align, turned, strong } = mark
      const [x, y] = place(at).split(' ')
      return `<text x="${x}" y="${y}" font-size="${number(size)}"${align === 'left' ? '' : ` text-anchor="${align === 'right' ? 'end' : 'middle'}"`}${
        strong ? ' font-weight="bold"' : ''}${turned ? ` transform="rotate(${number(-turned)} ${x} ${y})"` : ''}>${escaped(text)}</text>`
    }
  }
}

/** To a ten-thousandth of a millimetre, without useless zeros. */
const number = (value: number) => String(Math.round(value * 10000) / 10000 + 0)

const escaped = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
