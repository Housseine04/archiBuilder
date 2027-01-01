import type { Font } from './look'

/** One of them, or the usual one. */
export type FontName = Font | 'sans'

/** The files of a font as data addresses: the letters of every day, and the strong ones. Each font is loaded when a drawing needs it. */
const FILES: Record<FontName, () => Promise<[regular: { default: string }, strong: { default: string }]>> = {
  sans: () => Promise.all([import('./fonts/sheet-sans-regular.ttf?inline'), import('./fonts/sheet-sans-bold.ttf?inline')]),
  serif: () => Promise.all([import('./fonts/spectral-regular.ttf?inline'), import('./fonts/spectral-semibold.ttf?inline')]),
  narrow: () => Promise.all([import('./fonts/barlow-condensed-regular.ttf?inline'), import('./fonts/barlow-condensed-semibold.ttf?inline')]),
  hand: () => Promise.all([import('./fonts/architects-daughter-regular.ttf?inline'), import('./fonts/architects-daughter-bold.ttf?inline')]),
}

/** Two font files in base 64, as the PDF takes them. */
export interface FontFiles {
  regular: string
  strong: string
}

export async function filesOf(font: FontName): Promise<FontFiles> {
  const [regular, strong] = (await FILES[font]()).map(({ default: address }) => address.slice(address.indexOf(',') + 1)) as [string, string]
  return { regular, strong }
}

/** The shape of a letter as the path of an SVG, and its width. Both for a size of `perSize`. */
export interface Glyph {
  path: string
  width: number
}

/** The letters of one file. Their outlines are written in the SVG, so that it looks the same wherever it is opened. */
export interface Letters {
  perSize: number
  glyph(letter: string): Glyph
}

/** Reads a font file as `fonts/` holds them: simple outlines, short places, one table of letters. */
export function lettersOf(file: string): Letters {
  const bytes = Uint8Array.from(atob(file), (letter) => letter.charCodeAt(0))
  const view = new DataView(bytes.buffer)
  const tables = new Map(Array.from({ length: view.getUint16(4) }, (_, i) => {
    const at = 12 + 16 * i
    return [String.fromCharCode(...bytes.subarray(at, at + 4)), view.getUint32(at + 8)] as const
  }))
  const [head, loca, glyf, hmtx, cmap] = ['head', 'loca', 'glyf', 'hmtx', 'cmap'].map((name) => tables.get(name)!) as [number, number, number, number, number]
  const numbers = cmap + 12
  const count = view.getUint16(numbers + 6) / 2

  /** Each run of letters is given by its end, its start and how far its glyphs are from its letters. */
  const numberOf = (code: number): number => {
    for (let i = 0; i < count; i++) {
      if (code > view.getUint16(numbers + 14 + 2 * i)) continue
      const start = view.getUint16(numbers + 16 + 2 * count + 2 * i)
      return code < start ? 0 : (code + view.getUint16(numbers + 16 + 4 * count + 2 * i)) & 0xffff
    }
    return 0
  }
  const made = new Map<string, Glyph>()
  return {
    perSize: view.getUint16(head + 18),
    glyph(letter) {
      const known = made.get(letter)
      if (known) return known
      const number = numberOf(letter.charCodeAt(0))
      const [from, to] = [number, number + 1].map((one) => 2 * view.getUint16(loca + 2 * one)) as [number, number]
      const glyph = { path: number > 0 && to > from ? outline(view, glyf + from) : '', width: number > 0 ? view.getUint16(hmtx + 4 * number) : 0 }
      made.set(letter, glyph)
      return glyph
    },
  }
}

/** What the bits of a point say. */
const [ON, SHORT_X, SHORT_Y, REPEATED, SAME_X, SAME_Y] = [1, 2, 4, 8, 16, 32]

function outline(view: DataView, start: number): string {
  const rings = view.getInt16(start)
  const ends = Array.from({ length: rings }, (_, i) => view.getUint16(start + 10 + 2 * i))
  let at = start + 10 + 2 * rings
  at += 2 + view.getUint16(at)
  const flags: number[] = []
  while (flags.length <= ends.at(-1)!) {
    const flag = view.getUint8(at++)
    const times = flag & REPEATED ? view.getUint8(at++) + 1 : 1
    for (let i = 0; i < times; i++) flags.push(flag)
  }
  const places = (short: number, same: number) => {
    let place = 0
    return flags.map((flag) => {
      if (flag & short) place += flag & same ? view.getUint8(at++) : -view.getUint8(at++)
      else if (!(flag & same)) {
        place += view.getInt16(at)
        at += 2
      }
      return place
    })
  }
  const xs = places(SHORT_X, SAME_X)
  const ys = places(SHORT_Y, SAME_Y)
  return ends.map((end, i) => {
    const first = i === 0 ? 0 : ends[i - 1]! + 1
    return ring(Array.from({ length: end - first + 1 }, (_, k) => ({ x: xs[first + k]!, y: ys[first + k]!, isOn: (flags[first + k]! & ON) > 0 })))
  }).join('')
}

interface Corner {
  x: number
  y: number
  isOn: boolean
}

/** Between two points that only pull the line, it passes through the middle. */
function ring(points: readonly Corner[]): string {
  const middle = (a: Corner, b: Corner): Corner => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, isOn: true })
  const all = points.flatMap((point, i) => {
    const next = points[(i + 1) % points.length]!
    return point.isOn || next.isOn ? [point] : [point, middle(point, next)]
  })
  const first = all.findIndex(({ isOn }) => isOn)
  const turned = [...all.slice(first), ...all.slice(0, first)]
  const spot = ({ x, y }: Corner) => `${x} ${y}`
  let path = `M${spot(turned[0]!)}`
  for (let i = 1; i < turned.length; i++) {
    const point = turned[i]!
    if (point.isOn) path += `L${spot(point)}`
    else path += `Q${spot(point)} ${spot(turned[++i] ?? turned[0]!)}`
  }
  return `${path}Z`
}
