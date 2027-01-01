import { filesOf, lettersOf, type Letters } from './fonts'
import type { Font } from './look'
import { INKS, penOf, type Pen } from './pens'
import { fontFor } from './text'
import type { Ink, Mark, Page, Spot } from './types'

/** Each one has letters as wide as those of the PDF. */
const FONT = "Helvetica, Arial, 'Liberation Sans', sans-serif"

/** A page as an SVG file in real millimetres, with one group for each kind of line. */
export async function pageSvg({ title, width, height, marks, lines, logo }: Page): Promise<string> {
  const [w, h] = [number(width), number(height)]
  const place = ([x, y]: Spot) => `${number(x)} ${number(height - y)}`
  const outlines = await outlinesFor(marks)
  const groups = INKS.flatMap((ink) => {
    const own = marks.filter((mark) => mark.ink === ink)
    if (own.length === 0) return []
    const pen = penOf(ink, lines)
    const [fills, strokes, texts] = [own.filter(({ kind }) => kind === 'area'), own.filter(({ kind }) => kind === 'line' || kind === 'arc'), own.filter(({ kind }) => kind === 'text')]
    const drawn = (list: Mark[]) => list.map((mark) => outlines.write(mark, place) ?? shape(mark, pen, place)).join('\n')
    return [`<g id="${ink}">\n${[
      ...(fills.length > 0 ? [`<g fill="${pen.fill ?? pen.colour}" fill-rule="evenodd">\n${drawn(fills)}\n</g>`] : []),
      ...(strokes.length > 0 ? [`<g ${stroke(ink, pen)}>\n${drawn(strokes)}\n</g>`] : []),
      ...(texts.length > 0 ? [`<g fill="${pen.colour}" font-family="${FONT}">\n${drawn(texts)}\n</g>`] : []),
    ].join('\n')}\n</g>`]
  })
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}">`,
    `<title>${escaped(title)}</title>`,
    `<rect width="${w}" height="${h}" fill="#ffffff"/>`,
    ...outlines.definitions(),
    ...(logo ? [`<image x="${number(logo.at[0])}" y="${number(height - logo.at[1] - logo.height)}" width="${number(logo.width)}" height="${number(logo.height)}" href="${logo.address}"/>`] : []),
    ...groups,
    '</svg>',
  ].join('\n')
}

const fontOf = (mark: Mark) => (mark.kind === 'text' ? fontFor(mark.text, mark.font) : undefined)

/** The letters that the app brings are drawn once each, then placed: the file needs no font where it is opened. */
async function outlinesFor(marks: readonly Mark[]) {
  const fonts = new Set(marks.flatMap((mark) => fontOf(mark) ?? []))
  const letters = new Map<Font, { regular: Letters; strong: Letters }>()
  for (const font of fonts) {
    const { regular, strong } = await filesOf(font)
    letters.set(font, { regular: lettersOf(regular), strong: lettersOf(strong) })
  }
  const used = new Map<string, string>()
  return {
    /** Null for what is not written with one of these fonts. */
    write(mark: Mark, place: (spot: Spot) => string): string | null {
      const font = fontOf(mark)
      if (mark.kind !== 'text' || !font) return null
      const { at, text, size, align, turned = 0, strong } = mark
      const weight = strong ? 'strong' : 'regular'
      const { perSize, glyph } = letters.get(font)![weight]
      let along = 0
      const placed = [...text].map((letter) => {
        const { path, width } = glyph(letter)
        const id = `${font}-${weight}-${letter.charCodeAt(0)}`
        if (path) used.set(id, path)
        const use = path ? `<use href="#${id}"${along > 0 ? ` x="${along}"` : ''}/>` : ''
        along += width
        return use
      }).join('')
      const by = size / perSize
      const back = align === 'left' ? 0 : -along / (align === 'right' ? 1 : 2)
      return `<g role="img" aria-label="${escaped(text).replaceAll('"', '&quot;')}" transform="translate(${place(at)})${turned ? ` rotate(${number(-turned)})` : ''} scale(${by.toFixed(7)} ${(-by).toFixed(7)})${back ? ` translate(${number(back)} 0)` : ''}">${placed}</g>`
    },
    definitions: () => (used.size > 0 ? [`<defs>\n${[...used].map(([id, path]) => `<path id="${id}" d="${path}"/>`).join('\n')}\n</defs>`] : []),
  }
}

const stroke = (ink: Ink, { width, colour, dash }: Pen) =>
  `fill="none" stroke="${colour}" stroke-width="${width}" stroke-linejoin="${ink === 'cut' ? 'miter' : 'round'}"${dash ? ` stroke-dasharray="${dash.join(' ')}"` : ' stroke-linecap="round"'}`

function shape(mark: Mark, pen: Pen, place: (spot: Spot) => string): string {
  const path = (points: Spot[], closed: boolean) => `M${points.map(place).join('L')}${closed ? 'Z' : ''}`
  switch (mark.kind) {
    case 'line': return `<path d="${path(mark.points, mark.closed)}"${mark.colour ? ` stroke="${mark.colour}"` : ''}/>`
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
