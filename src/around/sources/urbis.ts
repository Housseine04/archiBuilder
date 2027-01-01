import type { Point } from '../../core/types'
import { signedArea, type Polygon } from '../../plan/polygon'
import { MARGIN, RADIUS, STRAIGHT } from '../constants'
import { fromLambert, type Globe } from '../frame'
import { lambert72 } from '../lambert'
import { filesIn } from '../read/archive'
import { get, MapTrouble, NothingThere, part, type Ask } from '../read/net'
import { clipped, simplerPolygon } from '../read/outline'
import { solidsIn } from '../read/solids'
import type { Extract, GroundKind, Neighbour, Source, Tree } from '../types'

/** The official maps of the Brussels Region, in the public domain. */
const MAPS = 'https://geoservices-vector.irisnet.be/geoserver'
const LICENCE = 'CC0'
const LINK = 'https://datastore.brussels'

/** The first lines of the list of editions, which name every one of them. */
const FIRST_LINES = 24_576

/** The Region fits in this rectangle of the Belgian grid, with some of its neighbours. */
const REGION = { west: 141_000, south: 161_000, east: 159_000, north: 179_000 }

/** The square kilometres that the circle touches, by the names of their files. */
export function squaresAround(centre: Globe, radius = RADIUS): string[] {
  const [x, y] = lambert72(centre)
  const squares: string[] = []
  for (let row = Math.floor((y - radius) / 1000); row <= Math.floor((y + radius) / 1000); row++) {
    for (let column = Math.floor((x - radius) / 1000); column <= Math.floor((x + radius) / 1000); column++) squares.push(`${column}${row}`)
  }
  return squares
}

interface Shape {
  type: string
  coordinates: unknown
}

/** What is asked is a little wider and rounded, so that the service never learns the exact place. */
const ROUND = 100

function squareAround(centre: Globe): { west: number; south: number; east: number; north: number } {
  const [x, y] = lambert72(centre)
  const [low, high] = [(v: number) => Math.floor((v - RADIUS) / ROUND) * ROUND, (v: number) => Math.ceil((v + RADIUS) / ROUND) * ROUND]
  return { west: low(x), south: low(y), east: high(x), north: high(y) }
}

const isNear = (ring: readonly Point[]) => clipped([{ outer: [...ring], holes: [] }], RADIUS + MARGIN).length > 0

async function features(ask: Ask, layer: string, centre: Globe, filter: string, signal: AbortSignal | undefined): Promise<Array<{ geometry: Shape; properties: Record<string, unknown> }>> {
  const { west, south, east, north } = squareAround(centre)
  const query = new URLSearchParams({
    service: 'WFS', version: '2.0.0', request: 'GetFeature', typeNames: layer, outputFormat: 'application/json', srsName: 'EPSG:31370',
    cql_filter: `BBOX(geom,${west},${south},${east},${north},'EPSG:31370') AND ${filter}`,
  })
  const answer = await get(ask, `${MAPS}/${layer.split(':')[0]}/wfs?${query}`, signal)
  return ((await answer.json()) as { features: Array<{ geometry: Shape; properties: Record<string, unknown> }> }).features
}

/** S street, I crossing, P square for pedestrians, SW pavement, G green. The others are rails and stations. */
const KINDS: Record<string, GroundKind> = { S: 'street', I: 'street', P: 'pavement', SW: 'pavement', G: 'green' }

/** `all` when everything asked lies in the Region, its outline when only a part does, null outside. */
export async function regionAt(ask: Ask, centre: Globe, signal?: AbortSignal): Promise<'all' | Polygon[] | null> {
  const [x, y] = lambert72(centre)
  if (x < REGION.west || x > REGION.east || y < REGION.south || y > REGION.north) return null
  const { west, south, east, north } = squareAround(centre)
  const square = `POLYGON((${west} ${south},${east} ${south},${east} ${north},${west} ${north},${west} ${south}))`
  const region = (cql_filter: string, more: Record<string, string>) => get(ask, `${MAPS}/urbisvector/wfs?${new URLSearchParams({
    service: 'WFS', version: '2.0.0', request: 'GetFeature', typeNames: 'urbisvector:Region', srsName: 'EPSG:31370', cql_filter, ...more,
  })}`, signal)
  const count = /numberMatched="(\d+)"/.exec(await (await region(`CONTAINS(geom,${square})`, { resultType: 'hits' })).text())
  if (count?.[1] === '1') return 'all'
  const found = (await (await region(`INTERSECTS(geom,${square})`, { outputFormat: 'application/json' })).json()) as { features: Array<{ geometry: Shape }> }
  const outline = found.features.flatMap(({ geometry }) => polygons(geometry, fromLambert(centre)))
  return outline.length > 0 ? outline : null
}

export async function brusselsStreets(ask: Ask, centre: Globe, signal?: AbortSignal): Promise<Extract['grounds']> {
  const place = fromLambert(centre)
  const found = await features(ask, 'urbisvector:StreetSurfaces', centre, 'LVL=0', signal)
  return found.flatMap(({ geometry, properties }) => {
    const kind = KINDS[String(properties.TYPE)]
    return kind ? polygons(geometry, place).filter(({ outer }) => isNear(outer)).map((area) => ({ kind, area: simplerPolygon(area, STRAIGHT) })) : []
  })
}

export async function brusselsTrees(ask: Ask, centre: Globe, signal?: AbortSignal): Promise<Tree[]> {
  const place = fromLambert(centre)
  const found = await features(ask, 'urbistopo:TopoPoints', centre, "TYPE='BG0101P'", signal)
  return found.flatMap(({ geometry, properties }) => {
    const [at] = geometry.type === 'MultiPoint' ? (geometry.coordinates as Point[]) : [geometry.coordinates as Point]
    if (!at) return []
    const spot = place(at)
    return Math.hypot(...spot) < RADIUS ? [{ id: `t-${String(properties.INSPIRE_ID ?? properties.ID).split('/').at(-1)}`, at: spot, height: null }] : []
  })
}

function polygons({ type, coordinates }: Shape, place: (at: Point) => Point): Polygon[] {
  const all = type === 'Polygon' ? [coordinates as Point[][]] : type === 'MultiPolygon' ? (coordinates as Point[][][]) : []
  return all.map(([outer = [], ...holes]) => ({ outer: ring(outer, place, 1), holes: holes.map((hole) => ring(hole, place, -1)) }))
}

/** The file repeats the first point at the end. */
function ring(points: Point[], place: (at: Point) => Point, sign: 1 | -1): Point[] {
  const open = points.slice(0, -1).map(place)
  return Math.sign(signedArea(open)) === sign ? open : open.reverse()
}

/** `relay` is the address of our own server that passes these files on: the service refuses the pages of other sites. See relay.ts. */
export async function brusselsSolids(ask: Ask, relay: string, centre: Globe, signal?: AbortSignal): Promise<{ neighbours: Neighbour[]; edition: string }> {
  const list = new TextDecoder().decode(await part(ask, `${relay}/editions`, 0, FIRST_LINES, signal))
  const edition = [...list.matchAll(/_(\d{8})\.zip/g)].map(([, day]) => day!).sort().at(-1)
  if (!edition) throw new MapTrouble("La liste des bâtiments de Bruxelles n'est pas lisible.")
  const place = fromLambert(centre)
  const isInside = ([x, y]: Point) => Math.hypot(x, y) < RADIUS
  const squares = await Promise.all(squaresAround(centre).map(async (square) => {
    try {
      const [shapes, table] = await filesIn(ask, `${relay}/${square}/${edition}`, ['_BuildingSolids.shp', '_BuildingSolids.dbf'], signal)
      return solidsIn(shapes!, table!, place, isInside)
    } catch (error) {
      // At the edge of the Region, a square kilometre can have no building of its own.
      if (error instanceof NothingThere) return []
      throw error
    }
  }))
  // A building across two squares is in both files.
  return { neighbours: [...new Map(squares.flat().map((one) => [one.id, one])).values()], edition }
}

const day = (edition: string) => `${edition.slice(0, 4)}-${edition.slice(4, 6)}-${edition.slice(6)}`

export const urbisSource = (gives: string, id: string, edition: string): Source =>
  ({ id, gives, credit: 'UrbIS © Paradigm', link: LINK, licence: LICENCE, edition: /^\d{8}$/.test(edition) ? day(edition) : edition })
