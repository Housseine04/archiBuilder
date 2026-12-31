import { inflateSync } from 'node:zlib'
import type { Id, Project, Settings } from '../src/core/types'
import type { Drawing, Ink, Mark, NotYet, Page } from '../src/draw'
import type { Shape } from '../src/shapes/types'

/** Reads drawings, SVG and PDF files back, without the code that wrote them. */

export type Dot = readonly [x: number, y: number]

export const settings: Settings = {
  north: { status: 'confirmed', value: 90, origin: { kind: 'architect' } }, location: null, areaRule: 'finished-faces', sheetFormat: 'A3',
  scales: { plan: 50, section: 50, elevation: 100 }, planCut: 1.2,
  titleBlock: { project: 'Maison inventée', client: 'Client inventé', author: 'Architecte inventée' },
  tolerance: { length: 0.002, ratio: 0, uncertain: 0, area: 0.01 },
}

export const withSettings = (project: Project, more: Partial<Settings> = {}): Project => ({ ...project, settings: { ...settings, ...more } })

export function drawn<T extends Drawing | Page>(result: T | NotYet): T {
  if ('missing' in result) throw new Error(result.missing.join(' '))
  return result
}

export const missingOf = (result: Drawing | Page | NotYet): string[] => ('missing' in result ? result.missing : [])

export const textsOf = (marks: readonly Mark[], ...inks: Ink[]): string[] =>
  marks.flatMap((mark) => (mark.kind === 'text' && (inks.length === 0 || inks.includes(mark.ink)) ? [mark.text] : []))

/** Every straight piece of line of some inks, in metres from the origin of the project. */
export function segmentsOf({ marks, scale, origin }: Drawing, ...inks: Ink[]): [Dot, Dot][] {
  const metres = ([x, y]: Dot): Dot => [((x - origin[0]) * scale) / 1000, ((y - origin[1]) * scale) / 1000]
  return marks.flatMap((mark) => {
    if (mark.kind !== 'line' || !inks.includes(mark.ink)) return []
    const points = mark.points.map(metres)
    return points.slice(1).map((to, i): [Dot, Dot] => [points[i]!, to]).concat(mark.closed ? [[points.at(-1)!, points[0]!]] : [])
  })
}

export const lengthOf = (segments: readonly [Dot, Dot][]) => segments.reduce((total, [a, b]) => total + Math.hypot(b[0] - a[0], b[1] - a[1]), 0)

export function extent(points: readonly Dot[]) {
  const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)]
  return { left: Math.min(...xs), right: Math.max(...xs), bottom: Math.min(...ys), top: Math.max(...ys) }
}

/** The corners of every path in one group of an SVG file. */
export function svgPaths(svg: string, ink: Ink): Dot[][] {
  const start = svg.indexOf(`<g id="${ink}">`)
  if (start < 0) return []
  const end = svg.indexOf('\n<g id=', start + 1)
  return [...svg.slice(start, end < 0 ? undefined : end).matchAll(/ d="([^"]*)"/g)].map(([, path]) => pairs(path!))
}

const pairs = (text: string): Dot[] => {
  const numbers = (text.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number)
  return Array.from({ length: numbers.length / 2 }, (_, i): Dot => [numbers[2 * i]!, numbers[2 * i + 1]!])
}

/** The drawing instructions of each page of a PDF file, and the size of its pages in millimetres. */
export function readPdf(bytes: Uint8Array): { pages: string[]; sizes: Dot[] } {
  const file = Buffer.from(bytes)
  const text = file.toString('latin1')
  const pages: string[] = []
  for (const { index, 0: head } of text.matchAll(/stream\r?\n/g)) {
    if (text.slice(index - 3, index) === 'end') continue
    const start = index + head.length
    const content = inflateSync(file.subarray(start, text.indexOf('endstream', start))).toString('latin1')
    if (/\bre\b|\bl\b|Tj/.test(content)) pages.push(content)
  }
  const sizes = [...text.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map(([, w, h]): Dot => [mm(Number(w)), mm(Number(h))])
  return { pages, sizes }
}

/** 72 points make one inch of 25.4 mm. */
export const mm = (points: number) => (points / 72) * 25.4

/** The corners of every path of a PDF page, in millimetres from the bottom left. */
export function pdfPaths(page: string): Dot[][] {
  const paths: Dot[][] = []
  for (const [, x, y, action] of page.matchAll(/(-?[\d.]+) (-?[\d.]+) ([ml])\b/g)) {
    if (action === 'm') paths.push([])
    paths.at(-1)!.push([mm(Number(x)), mm(Number(y))])
  }
  return paths
}

export const pdfTexts = (page: string): string[] =>
  [...page.matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)].map(([, text]) => text!.replace(/\\(.)/g, '$1'))

/** A triangle of a building as one view sees it: across, up, and away from the viewer. */
type Corner = readonly [u: number, v: number, depth: number]
export interface Facet {
  corners: readonly [Corner, Corner, Corner]
  look: string
  isClear: boolean
  /** The underside of a stair, which is twisted where the steps turn and stands for a smooth surface. */
  isUnderStair: boolean
}

export function facetsOf(shapes: Iterable<Shape>, view: (x: number, y: number, z: number) => Corner): Facet[] {
  return [...shapes].flatMap(({ type, pieces }) => pieces.flatMap(({ role, finish, colour, positions, indices }) => {
    const at = (i: number) => [positions[3 * i]!, positions[3 * i + 1]!, positions[3 * i + 2]!] as const
    return Array.from({ length: indices.length / 3 }, (_, t): Facet => {
      const [a, b, c] = [at(indices[3 * t]!), at(indices[3 * t + 1]!), at(indices[3 * t + 2]!)]
      const up = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
      return {
        corners: [view(...a), view(...b), view(...c)], look: `${role === 'glass' ? 'glass' : ''} ${finish} ${colour ?? ''}`,
        isClear: type === 'railing' && role === 'glass', isUnderStair: role === 'step' && up < 0,
      }
    })
  }))
}

export interface Pixels {
  columns: number
  rows: number
  /** The middle of a pixel, in metres. */
  at(column: number, row: number): Dot
  depth: Float64Array
  /** Which triangle is in front, or -1. */
  facet: Int32Array
  /** In how many volumes the pixel starts: it leaves each of them once more than it enters it. Those volumes are cut. */
  inside: Int16Array
}

/** What is in front at each pixel of a grid: the plainest way to remove hidden parts, slow but certain. */
export function depthBuffer(facets: readonly Facet[], size: number, from = -Infinity): Pixels {
  const all = facets.flatMap(({ corners }) => corners.map(([u, v]): Dot => [u, v]))
  let [left, right, top] = [Infinity, -Infinity, -Infinity]
  for (const [u, v] of all) [left, right, top] = [Math.min(left, u), Math.max(right, u), Math.max(top, v)]
  // Pixels never fall exactly on the round sizes of a building.
  const [u0, v0] = [left - 3.37 * size, 0.41 * size]
  const [columns, rows] = [Math.ceil((right - u0) / size) + 3, Math.ceil((top - v0) / size) + 3]
  const depth = new Float64Array(columns * rows).fill(Infinity)
  const facet = new Int32Array(columns * rows).fill(-1)
  const inside = new Int16Array(columns * rows)
  facets.forEach(({ corners: [a, b, c], isClear }, index) => {
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    if (isClear || Math.abs(area) < 1e-12) return
    const [low, high] = [Math.min(a[1], b[1], c[1]), Math.max(a[1], b[1], c[1])]
    const [start, end] = [Math.min(a[0], b[0], c[0]), Math.max(a[0], b[0], c[0])]
    for (let row = Math.max(0, Math.ceil((low - v0) / size)); row <= (high - v0) / size; row++) {
      for (let column = Math.ceil((start - u0) / size); column <= (end - u0) / size; column++) {
        const [u, v] = [u0 + column * size, v0 + row * size]
        const s = ((u - a[0]) * (c[1] - a[1]) - (v - a[1]) * (c[0] - a[0])) / area
        const t = ((b[0] - a[0]) * (v - a[1]) - (b[1] - a[1]) * (u - a[0])) / area
        if (s < 0 || t < 0 || s + t > 1) continue
        const away = a[2] + s * (b[2] - a[2]) + t * (c[2] - a[2])
        const pixel = row * columns + column
        if (away >= from) inside[pixel]! += area > 0 ? -1 : 1
        if (away >= from && away < depth[pixel]!) {
          depth[pixel] = away
          facet[pixel] = index
        }
      }
    }
  })
  return { columns, rows, depth, facet, inside, at: (column, row) => [u0 + column * size, v0 + row * size] }
}

export const shapeMap = (shapes: readonly Shape[]): ReadonlyMap<Id, Shape> => new Map(shapes.map((shape) => [shape.id, shape]))
