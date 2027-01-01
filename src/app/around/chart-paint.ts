import { CHART_KINDS, type ChartKind, type ChartName, type ChartTile, type Outlines } from '../../around/chart'
import type { Tile } from '../../around/read/tiles'
import { COLOUR, FONT } from '../draft/constants'
import type { Size, Spot } from '../draft/view'
import { above, keyOf, pixelsOf, toChart, type ChartView } from './chart-view'
import { GROUND, PIN } from './constants'

/** A square ready to be drawn at any size. */
export interface DrawnTile {
  paths: Record<ChartKind, Path2D>
  names: readonly ChartName[]
}

export const drawn = ({ outlines, names }: ChartTile): DrawnTile =>
  ({ paths: Object.fromEntries(CHART_KINDS.map((kind) => [kind, pathOf(outlines[kind])])) as DrawnTile['paths'], names })

function pathOf({ points, starts }: Outlines): Path2D {
  const path = new Path2D()
  starts.forEach((start, i) => {
    path.moveTo(points[start]!, points[start + 1]!)
    for (let at = start + 2; at < (starts[i + 1] ?? points.length); at += 2) path.lineTo(points[at]!, points[at + 1]!)
  })
  return path
}

const FILLS = [['green', GROUND.green], ['water', GROUND.water], ['building', '#e4dfd3']] as const
/** Metres of a street on the ground near the town, and never thinner than some pixels. */
const LINES: ReadonlyArray<readonly [kind: ChartKind, colour: string, metres: number, least: number, dash?: readonly number[]]> = [
  ['border', COLOUR.quiet, 0, 0.8, [6, 4]], ['path', '#d8d3c7', 1.5, 0.7], ['rail', '#a7a396', 1.5, 0.7], ['street', '#c9c4b7', 6, 0.7], ['avenue', '#b3ada0', 10, 1.6],
]
/** Of the whole world, at the latitude of Belgium. */
const METRES = 25_300_000

/** The whole plan, with what stands in for the squares that are on their way. */
export function paintChart(pen: CanvasRenderingContext2D, view: ChartView, size: Size, tiles: readonly Tile[], ready: ReadonlyMap<string, DrawnTile>): void {
  pen.fillStyle = COLOUR.sheet
  pen.fillRect(0, 0, size.width, size.height)
  const names: Array<ChartName & { place: Spot; wide: number }> = []
  const seen = new Set<string>()
  for (const tile of tiles) {
    const shown = [tile, ...above(tile)].find((one) => ready.has(keyOf(one)))
    if (!shown) continue
    const { paths, names: here } = ready.get(keyOf(shown))!
    const corner = (one: Tile) => toChart(view, size, [one.column / 2 ** one.zoom, one.row / 2 ** one.zoom])
    const [[left, top], side] = [corner(tile), pixelsOf(view.zoom) / 2 ** tile.zoom]
    const [[x, y], wide] = [corner(shown), pixelsOf(view.zoom) / 2 ** shown.zoom]
    pen.save()
    pen.beginPath()
    pen.rect(Math.floor(left), Math.floor(top), Math.ceil(side) + 1, Math.ceil(side) + 1)
    pen.clip()
    pen.translate(x, y)
    pen.scale(wide, wide)
    for (const [kind, colour] of FILLS) {
      pen.fillStyle = colour
      pen.fill(paths[kind], 'evenodd')
    }
    pen.lineJoin = 'round'
    for (const [kind, colour, metres, least, dash = []] of LINES) {
      pen.strokeStyle = colour
      pen.lineWidth = Math.max(least, (metres * pixelsOf(view.zoom)) / METRES) / wide
      pen.setLineDash(dash.map((length) => length / wide))
      pen.stroke(paths[kind])
    }
    pen.restore()
    if (seen.has(keyOf(shown))) continue
    seen.add(keyOf(shown))
    names.push(...here.map((name) => ({ ...name, place: [x + name.at[0] * wide, y + name.at[1] * wide] as const, wide })))
  }
  paintNames(pen, names.sort((a, b) => a.rank - b.rank), size)
}

/** The most important first. One that would touch another is left out. */
function paintNames(pen: CanvasRenderingContext2D, names: ReadonlyArray<ChartName & { place: Spot; wide: number }>, { width, height }: Size) {
  const taken: Array<{ x: number; y: number; reach: number; text: string }> = []
  pen.textAlign = 'center'
  pen.textBaseline = 'middle'
  pen.lineJoin = 'round'
  pen.strokeStyle = COLOUR.sheet
  pen.lineWidth = 3.5
  for (const { text, place: [x, y], turn, rank, room, wide } of names) {
    if (x < 0 || y < 0 || x > width || y > height) continue
    const isStreet = room !== null
    const large = isStreet ? 12 : rank < 2 ? 16 : rank < 3 ? 14 : 12
    pen.font = `${rank < 2 ? 500 : 400} ${large}px ${FONT}`
    const half = pen.measureText(text).width / 2
    if (isStreet && room * wide < half * 2) continue
    const reach = half + 6
    if (taken.some((one) => (one.text === text && isStreet && Math.hypot(one.x - x, one.y - y) < 260) || (Math.abs(one.x - x) < one.reach + reach && Math.abs(one.y - y) < 18))) continue
    taken.push({ x, y, reach, text })
    pen.save()
    pen.translate(x, y)
    pen.rotate(turn)
    pen.fillStyle = isStreet ? COLOUR.quiet : COLOUR.ink
    pen.strokeText(text, 0, 0)
    pen.fillText(text, 0, 0)
    pen.restore()
  }
}

/** Its point is exactly on the place. */
export function paintPin(pen: CanvasRenderingContext2D, [x, y]: Spot): void {
  const { height, radius } = PIN
  pen.strokeStyle = pen.fillStyle = COLOUR.accent
  pen.lineWidth = 1.6
  pen.beginPath()
  pen.moveTo(x, y)
  pen.lineTo(x, y - height)
  pen.stroke()
  pen.beginPath()
  pen.arc(x, y - height - radius, radius, 0, Math.PI * 2)
  pen.fill()
  pen.beginPath()
  pen.arc(x, y, 2.4, 0, Math.PI * 2)
  pen.fill()
}
