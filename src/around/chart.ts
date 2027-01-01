import type { Point } from '../core/types'
import { featuresOf, type Feature } from './read/features'
import type { Ask } from './read/net'
import { openTiles, type Tile } from './read/tiles'
import { archive, lastEdition } from './sources/overture'

/**
 * The plan on which the architect puts a pin: the map of the world, drawn from five of its scales. Nothing of it is kept.
 */

/** From far to near. Each scale is used until the next one takes over. */
export const CHART_ZOOMS = [6, 8, 10, 12, 14] as const

export const CHART_KINDS = ['green', 'water', 'building', 'border', 'path', 'rail', 'street', 'avenue'] as const
export type ChartKind = (typeof CHART_KINDS)[number]

/** Lines and areas: the places of each one after the other, two numbers each, and where each one begins. */
export interface Outlines {
  points: Float32Array
  starts: Uint32Array
}

export interface ChartName {
  text: string
  at: Point
  /** Along its street, in radians clockwise, or 0. */
  turn: number
  /** The most important first. */
  rank: number
  /** Length of its street, as a part of the tile. Null for a town. */
  room: number | null
}

/** One square of the plan. Places are parts of it, from its north-west corner. */
export interface ChartTile {
  outlines: Record<ChartKind, Outlines>
  names: ChartName[]
}

type Theme = 'divisions' | 'transportation' | 'base' | 'buildings'
const LAYERS: Record<Theme, readonly string[]> = {
  divisions: ['division', 'division_boundary'], transportation: ['segment'], base: ['water', 'land_use', 'land'], buildings: ['building'],
}
const THEMES: Record<(typeof CHART_ZOOMS)[number], readonly Theme[]> = {
  6: ['divisions'], 8: ['divisions'], 10: ['divisions', 'transportation'], 12: ['divisions', 'transportation', 'base'], 14: ['transportation', 'base', 'buildings'],
}
/** Water and parks are heavy in the finest squares: the nearest scale takes them from the one before. */
const SOFT_ZOOM = 12

const AVENUES = new Set(['motorway', 'trunk', 'primary', 'secondary'])
const PATHS = new Set(['footway', 'path', 'cycleway', 'steps', 'track', 'bridleway', 'sidewalk', 'crosswalk'])
const GREEN = new Set(['park', 'garden', 'forest', 'wood', 'cemetery', 'nature_reserve', 'golf_course', 'recreation_ground', 'grass', 'meadow', 'village_green'])
const TOWNS = ['country', 'city', 'town', 'village', 'hamlet', 'neighborhood']

/** Opens the last edition of the map at the first square that is asked. */
export function createChart(ask: Ask): (tile: Tile) => Promise<ChartTile> {
  let edition: Promise<string> | null = null
  const archives = new Map<Theme, ReturnType<typeof openTiles>>()
  const soft = new Map<string, Promise<Map<string, Feature[]>>>()

  async function read(theme: Theme, tile: Tile): Promise<Map<string, Feature[]>> {
    edition ??= lastEdition(ask)
    const url = archive(await edition.catch((error: unknown) => { edition = null; throw error }), theme)
    const tiles = archives.get(theme) ?? openTiles(ask, url)
    archives.set(theme, tiles)
    const data = await tiles.tile(tile).catch((error: unknown) => { archives.delete(theme); throw error })
    return data ? featuresOf(data, LAYERS[theme]) : new Map()
  }

  /** What covers the square in a coarser one, in the places of the square. */
  async function parent(tile: Tile): Promise<Map<string, Feature[]>> {
    const wide = 2 ** (tile.zoom - SOFT_ZOOM)
    const above = { zoom: SOFT_ZOOM, column: Math.floor(tile.column / wide), row: Math.floor(tile.row / wide) }
    const key = `${above.column}/${above.row}`
    const found = soft.get(key) ?? read('base', above)
    soft.set(key, found)
    const layers = await found.catch((error: unknown) => { soft.delete(key); throw error })
    if (wide === 1) return layers
    const [left, top] = [tile.column % wide, tile.row % wide]
    return new Map([...layers].map(([layer, features]) => [layer, features.flatMap((feature): Feature[] => {
      const parts = feature.parts.map((part) => part.map(([x, y]): Point => [x * wide - left, y * wide - top]))
      const isNear = parts.some((part) => [0, 1].every((axis) => part.some((at) => at[axis]! > 0) && part.some((at) => at[axis]! < 1)))
      return isNear ? [{ ...feature, parts }] : []
    })]))
  }

  return async (tile) => {
    const themes = THEMES[tile.zoom as keyof typeof THEMES]
    const layers = new Map((await Promise.all(themes.map((theme) => (theme === 'base' ? parent(tile) : read(theme, tile))))).flatMap((found) => [...found]))
    const of = (layer: string, kind: Feature['kind']) => (layers.get(layer) ?? []).filter((feature) => feature.kind === kind)
    const roads = of('segment', 'line')
    const lines: Record<ChartKind, Feature[]> = {
      green: [...of('land', 'area'), ...of('land_use', 'area')].filter(({ properties }) => GREEN.has(String(properties.class))),
      water: of('water', 'area').filter(({ properties }) => properties.class !== 'swimming_pool' && !(Number(properties.level) < 0)),
      building: of('building', 'area'), border: of('division_boundary', 'line'), path: [], rail: [], street: [], avenue: [],
    }
    for (const road of roads) lines[roadKind(road.properties)].push(road)
    return {
      outlines: Object.fromEntries(CHART_KINDS.map((kind) => [kind, outlinesOf(lines[kind])])) as ChartTile['outlines'],
      names: [...townNames(of('division', 'point')), ...(tile.zoom === 14 ? streetNames(roads) : [])].sort((a, b) => a.rank - b.rank),
    }
  }
}

/** Seen from far, the map does not say what most streets are. */
function roadKind({ class: name, subtype }: Feature['properties']): ChartKind {
  if (subtype === 'rail' || /gauge|tram|subway|rail/.test(String(name))) return 'rail'
  return AVENUES.has(String(name)) ? 'avenue' : PATHS.has(String(name)) ? 'path' : 'street'
}

function outlinesOf(features: readonly Feature[]): Outlines {
  const parts = features.flatMap((feature) => feature.parts)
  const points = new Float32Array(parts.reduce((sum, part) => sum + part.length * 2, 0))
  const starts = new Uint32Array(parts.length)
  let at = 0
  parts.forEach((part, i) => {
    starts[i] = at
    for (const [x, y] of part) {
      points[at++] = x
      points[at++] = y
    }
  })
  return { points, starts }
}

/** In French where the map has it: « Gand ». */
function nameOf(properties: Feature['properties']): string | undefined {
  const { common, primary } = JSON.parse(String(properties.names ?? '{}')) as { common?: { fr?: string } | null; primary?: string }
  return common?.fr ?? primary ?? (properties['@name'] as string | undefined)
}

const townNames = (features: readonly Feature[]): ChartName[] => features.flatMap(({ properties, parts }) => {
  const [text, rank, at] = [nameOf(properties), TOWNS.indexOf(String(properties.subtype === 'locality' ? properties.class : properties.subtype)), parts[0]?.[0]]
  return text && rank >= 0 && at ? [{ text, at, turn: 0, rank, room: null }] : []
})

/** Each name once in a square, along the longest straight piece of its street. */
function streetNames(roads: readonly Feature[]): ChartName[] {
  const names = new Map<string, ChartName>()
  for (const { properties, parts } of roads) {
    const text = roadKind(properties) === 'street' || roadKind(properties) === 'avenue' ? nameOf(properties) : undefined
    if (!text) continue
    for (const part of parts) {
      const [[ax, ay], [bx, by]] = [part[0]!, part.at(-1)!]
      const room = Math.hypot(bx - ax, by - ay)
      if (room <= (names.get(text)?.room ?? 0)) continue
      const [sx, sy] = bx < ax ? [ax - bx, ay - by] : [bx - ax, by - ay]
      names.set(text, { text, at: part[Math.floor(part.length / 2)]!, turn: Math.atan2(sy, sx), rank: TOWNS.length + 1 - room, room })
    }
  }
  return [...names.values()]
}
