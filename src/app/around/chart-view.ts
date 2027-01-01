import { CHART_ZOOMS } from '../../around/chart'
import type { Tile } from '../../around/read/tiles'
import type { Size, Spot } from '../draft/view'

/** What is seen of the world drawn as a square of 1 × 1: the place in the middle of the screen, and a zoom as usual for maps. */
export interface ChartView {
  at: Spot
  zoom: number
}

/** Side of the whole world at zoom 0, in pixels. */
const WORLD = 256
const ZOOM = { far: 6.5, near: 19 }

export const pixelsOf = (zoom: number) => WORLD * 2 ** zoom

export const toChart = ({ at, zoom }: ChartView, { width, height }: Size, [x, y]: Spot): Spot =>
  [width / 2 + (x - at[0]) * pixelsOf(zoom), height / 2 + (y - at[1]) * pixelsOf(zoom)]

export const fromChart = ({ at, zoom }: ChartView, { width, height }: Size, [x, y]: Spot): Spot =>
  [at[0] + (x - width / 2) / pixelsOf(zoom), at[1] + (y - height / 2) / pixelsOf(zoom)]

/** What was under `from` comes under `to`, that many times larger. */
export function carriedChart(view: ChartView, size: Size, from: Spot, to: Spot, factor: number): ChartView {
  const held = fromChart(view, size, from)
  const zoom = Math.min(ZOOM.near, Math.max(ZOOM.far, view.zoom + Math.log2(factor)))
  const within = (v: number) => Math.min(1, Math.max(0, v))
  return { zoom, at: [within(held[0] - (to[0] - size.width / 2) / pixelsOf(zoom)), within(held[1] - (to[1] - size.height / 2) / pixelsOf(zoom))] }
}

/** A scale of the map takes over when its squares are this many times larger than usual: a few are then enough for a screen. */
const LATER = 1

/** The squares to show, the nearest to the middle first. */
export function tilesIn(view: ChartView, size: Size): Tile[] {
  const zoom = CHART_ZOOMS.findLast((one) => one + LATER <= view.zoom) ?? CHART_ZOOMS[0]
  const wide = 2 ** zoom
  const [left, top] = fromChart(view, size, [0, 0]).map((v) => Math.max(0, Math.floor(v * wide))) as [number, number]
  const [right, bottom] = fromChart(view, size, [size.width, size.height]).map((v) => Math.min(wide - 1, Math.floor(v * wide))) as [number, number]
  const tiles: Tile[] = []
  for (let row = top; row <= bottom; row++) for (let column = left; column <= right; column++) tiles.push({ zoom, column, row })
  const far = ({ column, row }: Tile) => Math.hypot(column + 0.5 - view.at[0] * wide, row + 0.5 - view.at[1] * wide)
  return tiles.sort((a, b) => far(a) - far(b))
}

export const keyOf = ({ zoom, column, row }: Tile) => `${zoom}/${column}/${row}`

/** The coarser squares that cover one, the nearest scale first. They stand in for it while it is on its way. */
export const above = ({ zoom, column, row }: Tile): Tile[] =>
  CHART_ZOOMS.filter((one) => one < zoom).reverse().map((one) => ({ zoom: one, column: column >> (zoom - one), row: row >> (zoom - one) }))
