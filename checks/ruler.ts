import { inflateSync } from 'node:zlib'
import { must } from './step.ts'

/** Measures an exported drawing as one does on paper, with a ruler. Everything is in millimetres of the sheet. */

type Spot = readonly [x: number, y: number]
interface Line { from: Spot; to: Spot }

export interface Sheet {
  width: number
  height: number
  lines: Line[]
  texts: Array<{ text: string; at: Spot }>
}

/** One point of a PDF is 1/72 inch. */
const POINT = 25.4 / 72
/** What an eye and a ruler do not see. */
const HAIR = 0.1
/** Shorter than a wall, even at 1:200, and longer than the ends of a dimension line. */
const WALL = 5

export function readSvg(svg: string): Sheet {
  const [, width, height] = /<svg[^>]* width="([\d.]+)mm" height="([\d.]+)mm"/.exec(svg) ?? []
  const [, across, up] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg) ?? []
  must(width !== undefined && height !== undefined, 'the SVG does not say its size in millimetres')
  must(width === across && height === up, 'one unit of the SVG is not one millimetre')
  const lines = [...svg.matchAll(/ d="([^"]*)"/g)].flatMap(([, path]) => path!.split('M').slice(1).flatMap((part) => {
    const spots = [...part.matchAll(/(-?[\d.]+)[ ,]+(-?[\d.]+)(?=\s*(?:[LZ]|$))/g)].map(([, x, y]): Spot => [Number(x), Number(y)])
    return linesOf(spots, part.includes('Z'))
  }))
  const texts = [...svg.matchAll(/<text x="([-\d.]+)" y="([-\d.]+)"[^>]*>([^<]*)</g)].map(([, x, y, text]) => ({ text: text!, at: [Number(x), Number(y)] as Spot }))
  return { width: Number(width), height: Number(height), lines, texts }
}

const linesOf = (spots: readonly Spot[], isClosed: boolean): Line[] =>
  spots.flatMap((to, i) => (i === 0 ? (isClosed && spots.length > 2 ? [{ from: spots.at(-1)!, to }] : []) : [{ from: spots[i - 1]!, to }]))

/** One sheet for each page. Lines are read as they are written: in points, without any other scale. */
export function readPdf(file: Buffer): Sheet[] {
  const text = file.toString('latin1')
  return [...text.matchAll(/\/Type \/Page\b[^]*?\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\][^]*?\/Contents (\d+) 0 R/g)].map(([, width, height, contents]) => {
    const start = text.search(new RegExp(`(?:^|\\n)${contents} 0 obj\\b`))
    const from = text.indexOf('stream', start) + 'stream'.length
    const body = file.subarray(from + (text[from] === '\r' ? 2 : 1), text.indexOf('endstream', from))
    const isPacked = text.slice(start, from).includes('/FlateDecode')
    return { width: Number(width) * POINT, height: Number(height) * POINT, ...readPage((isPacked ? inflateSync(body) : body).toString('latin1')) }
  })
}

function readPage(page: string): Pick<Sheet, 'lines' | 'texts'> {
  must(!/\d cm\b/.test(page.replace(/q[^Q]*\bDo\b[^Q]*Q/g, '')), 'the ruler cannot read this PDF: its lines have a scale of their own')
  const lines: Line[] = []
  const texts: Sheet['texts'] = []
  let spots: Spot[] = []
  let at: Spot = [0, 0]
  const end = (isClosed: boolean) => {
    lines.push(...linesOf(spots, isClosed))
    spots = []
  }
  const spotOf = (words: string[]): Spot => [Number(words.at(-3)) * POINT, Number(words.at(-2)) * POINT]
  for (const row of page.split('\n')) {
    const words = row.trim().split(/\s+/)
    const what = words.at(-1)
    if (what === 'm') end(false)
    if (what === 'm' || what === 'l') spots.push(spotOf(words))
    else if (what === 'h') end(true)
    else if (what === 'S' || what === 'f' || what === 'f*') end(false)
    else if (what === 'Td' || what === 'Tm') at = spotOf(words)
    else if (what === 'Tj') texts.push({ text: row.slice(row.indexOf('(') + 1, row.lastIndexOf(')')).replace(/\\([()\\])/g, '$1'), at })
  }
  return { lines, texts }
}

/** The line of a dimension goes past the walls that it measures by less than this. */
const PAST = 1.5

/** From wall to wall, along the horizontal line that carries a figure. */
export function widthUnder({ lines, texts }: Sheet, figure: string): number {
  const marks = texts.filter(({ text }) => text === figure)
  must(marks.length > 0, `the figure « ${figure} » is not on the sheet`)
  const [line] = marks.flatMap(({ at: [x, y] }) => lines.flatMap(({ from, to }) => {
    const [left, right] = [Math.min(from[0], to[0]), Math.max(from[0], to[0])]
    return Math.abs(from[1] - to[1]) < HAIR && left < x && x < right && right - left > WALL ? [{ left, right, gap: Math.abs(from[1] - y) }] : []
  })).sort((a, b) => a.gap - b.gap)
  must(line !== undefined, `no line carries the figure « ${figure} »`)
  const walls = lines.flatMap(({ from, to }) => (Math.abs(from[0] - to[0]) < HAIR && Math.abs(from[1] - to[1]) > WALL ? [from[0]] : []))
  const [west, east] = [line.left, line.right].map((end) => walls.filter((x) => Math.abs(x - end) < PAST).sort((a, b) => Math.abs(a - end) - Math.abs(b - end))[0])
  must(west !== undefined && east !== undefined, `the line of « ${figure} » does not go from wall to wall`)
  return east - west
}
