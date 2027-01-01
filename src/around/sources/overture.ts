import type { Point } from '../../core/types'
import { groupBy } from '../../core/values'
import { union } from '../../plan/arrangement'
import { area, type Polygon } from '../../plan/polygon'
import { MARGIN, RADIUS, STRAIGHT, STREET_WIDTHS } from '../constants'
import { toGlobe, toLocal, type Globe } from '../frame'
import { featuresOf, polygonsOf, type Feature } from '../read/features'
import { get, MapTrouble, type Ask } from '../read/net'
import { bandsOf, clipped, simplerPolygon } from '../read/outline'
import { fromSquare, openTiles, tilesOver } from '../read/tiles'
import type { Extract, GroundKind, Neighbour, Source, Tree } from '../types'

/** The map of the world by the Overture Maps foundation, mostly made from OpenStreetMap. */
const CATALOGUE = 'https://stac.overturemaps.org/catalog.json'
export const archive = (edition: string, theme: string) => `https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/${edition}/${theme}.pmtiles`

/** The finest tiles of each map. */
const FINEST = { buildings: 14, transportation: 14, base: 13 } as const
type Theme = keyof typeof FINEST

/** An edition leaves the service after two months: the last one is asked each time. */
export async function lastEdition(ask: Ask, signal?: AbortSignal): Promise<string> {
  const { latest } = (await (await get(ask, CATALOGUE, signal)).json()) as { latest?: unknown }
  if (typeof latest !== 'string' || !/^[\d.-]+$/.test(latest)) throw new MapTrouble("La date de la carte du monde n'est pas lisible.")
  return latest
}

/** What one map shows around a place, in the axes of the extract. Something cut between two tiles comes in several pieces. */
async function around(ask: Ask, edition: string, theme: Theme, layers: readonly string[], centre: Globe, signal?: AbortSignal): Promise<Map<string, Feature[]>> {
  const [globe, local, tiles] = [toGlobe(centre), toLocal(centre), openTiles(ask, archive(edition, theme), signal)]
  const reach = RADIUS + MARGIN
  const wanted = tilesOver(globe([-reach, reach]), globe([reach, -reach]), FINEST[theme])
  const found = new Map<string, Feature[]>(layers.map((layer) => [layer, []]))
  const isNear = (part: Point[]) => {
    const [xs, ys] = [part.map(([x]) => x), part.map(([, y]) => y)]
    return Math.min(...xs) < reach && Math.max(...xs) > -reach && Math.min(...ys) < reach && Math.max(...ys) > -reach
  }
  await Promise.all(wanted.map(async (tile) => {
    const data = await tiles.tile(tile)
    if (!data) return
    const wide = 2 ** tile.zoom
    for (const [layer, features] of featuresOf(data, layers)) {
      for (const feature of features) {
        const parts = feature.parts.map((part) => part.map(([x, y]): Point => local(fromSquare([(tile.column + x) / wide, (tile.row + y) / wide]))))
        if (parts.some(isNear)) found.get(layer)!.push({ ...feature, parts })
      }
    }
  }))
  return found
}

const positive = (value: unknown): number | null => (typeof value === 'number' && value > 0 ? value : null)
const shortId = (feature: Feature) => `o-${String(feature.properties.id).replace(/[^\da-z]/gi, '').slice(0, 12)}`

export async function worldBuildings(ask: Ask, edition: string, centre: Globe, signal?: AbortSignal): Promise<Neighbour[]> {
  const found = await around(ask, edition, 'buildings', ['building', 'building_part'], centre, signal)
  const standing = (layer: string) => whole(found.get(layer)!.filter(({ properties }) => properties.is_underground !== true))
  const parts = groupBy(standing('building_part'), ({ feature }) => String(feature.properties.building_id))
  const neighbours = standing('building').flatMap((one) => {
    const pieces = parts.get(String(one.feature.properties.id)) ?? []
    // The parts replace the building when each of them says how high it is.
    return pieces.length > 0 && pieces.every(({ feature: { properties: p } }) => positive(p.height) ?? positive(p.num_floors)) ? pieces : [one]
  })
  return neighbours.map(({ feature, footprint }): Neighbour => {
    const { height, num_floors, min_height, min_floor } = feature.properties
    const [metres, storeys] = [positive(min_height), positive(min_floor)]
    return {
      id: shortId(feature), footprint, volume: null, height: positive(height), storeys: positive(num_floors),
      under: metres !== null ? { height: metres } : storeys !== null ? { storeys } : null,
    }
  }).filter(({ footprint }) => footprint.some(({ outer }) => outer.some(([x, y]) => Math.hypot(x, y) < RADIUS)))
}

/** Joins the pieces of what was cut between two tiles. */
function whole(features: Feature[]): Array<{ feature: Feature; footprint: Polygon[] }> {
  return [...groupBy(features, ({ properties }) => String(properties.id)).values()].flatMap((pieces) => {
    const polygons = pieces.flatMap(({ parts }) => polygonsOf(parts))
    const footprint = (pieces.length > 1 ? union(polygons) : polygons).map((one) => simplerPolygon(one, STRAIGHT)).filter((one) => area(one) > 1)
    return footprint.length > 0 ? [{ feature: pieces[0]!, footprint }] : []
  })
}

/** Streets come as lines. They are drawn as wide as the map says, or as wide as their class suggests on a drawing. */
export async function worldStreets(ask: Ask, edition: string, centre: Globe, signal?: AbortSignal): Promise<Extract['grounds']> {
  const found = await around(ask, edition, 'transportation', ['segment'], centre, signal)
  return found.get('segment')!.flatMap(({ properties: p, parts }) => {
    const usual = STREET_WIDTHS[String(p.class)]
    if (p.subtype !== 'road' || usual === undefined || isHidden(p)) return []
    const width = rules(p.width_rules).find(({ value }) => typeof value === 'number')?.value as number | undefined
    const kind: GroundKind = WALKED.has(String(p.class)) ? 'pavement' : 'street'
    return parts.flatMap((line) => bandsOf(line, width ?? usual)).map((area) => ({ kind, area }))
  })
}

const WALKED = new Set(['pedestrian', 'footway', 'path', 'cycleway'])

interface Rule {
  value?: unknown
  values?: unknown
  between?: readonly [number, number]
}

const rules = (text: unknown): Rule[] => (typeof text === 'string' ? (JSON.parse(text) as Rule[]) : [])

/** In a tunnel, inside a building or below the ground over more than half of its length. */
function isHidden(properties: Feature['properties']): boolean {
  const hidden = [
    ...rules(properties.road_flags).filter(({ values }) => Array.isArray(values) && (values.includes('is_tunnel') || values.includes('is_indoor'))),
    ...rules(properties.level_rules).filter(({ value }) => Number(value) < 0),
  ]
  return hidden.some(({ between }) => !between || between[1] - between[0] > 0.5)
}

const GREEN = new Set([
  'park', 'garden', 'grass', 'grassland', 'meadow', 'forest', 'wood', 'shrub', 'shrubbery', 'scrub', 'heath', 'village_green', 'flowerbed', 'allotments',
  'dog_park', 'recreation_ground', 'cemetery', 'orchard', 'golf_course', 'pitch', 'nature_reserve', 'greenfield',
])
const PAVED = new Set(['pedestrian', 'plaza'])

/** Water, green and trees. Lawns are drawn before water, so that a pond stays visible in its park. */
export async function worldNature(ask: Ask, edition: string, centre: Globe, signal?: AbortSignal): Promise<{ grounds: Extract['grounds']; trees: Tree[] }> {
  const found = await around(ask, edition, 'base', ['land', 'land_use', 'water'], centre, signal)
  /** A canal under a square is not seen. */
  const isOpen = ({ kind, properties }: Feature) => kind === 'area' && !(Number(properties.level) < 0)
  const areas = (features: Feature[], kind: GroundKind) => features.filter(isOpen)
    .flatMap(({ parts }) => clipped(polygonsOf(parts), RADIUS + MARGIN)).map((area) => ({ kind, area: simplerPolygon(area, STRAIGHT) }))
  const land = [...found.get('land')!, ...found.get('land_use')!]
  const of = (classes: Set<string>) => land.filter(({ properties }) => classes.has(String(properties.class)))
  const trees = land.filter(({ kind, properties }) => kind === 'point' && properties.class === 'tree').flatMap((feature): Tree[] => {
    const at = feature.parts[0]?.[0]
    return at && Math.hypot(...at) < RADIUS ? [{ id: shortId(feature), at, height: heightOf(feature) }] : []
  })
  return {
    grounds: [...areas(of(GREEN), 'green'), ...areas(of(PAVED), 'pavement'), ...areas(found.get('water')!.filter(({ properties }) => properties.is_intermittent !== true), 'water')],
    trees: [...new Map(trees.map((tree) => [tree.id, tree])).values()],
  }
}

/** What people wrote about the tree: « 12 » or « 12 m ». */
function heightOf({ properties }: Feature): number | null {
  const { height } = JSON.parse(String(properties.source_tags ?? '{}')) as { height?: string }
  const found = /^(\d+(?:\.\d+)?)(?: ?m)?$/.exec(height ?? '')
  return found ? positive(Number(found[1])) : null
}

export const overtureSources = (edition: string, gives: string): Source[] => [
  { id: 'osm', gives, credit: "© les contributeurs d'OpenStreetMap", link: 'https://www.openstreetmap.org/copyright', licence: 'ODbL', edition },
  { id: 'overture', gives, credit: 'Overture Maps Foundation', link: 'https://overturemaps.org', licence: 'ODbL', edition },
]
