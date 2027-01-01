import type { Id, Point } from '../core/types'
import { contains, type Polygon } from '../plan/polygon'
import { RADIUS } from './constants'
import type { Globe } from './frame'
import { overlap } from './overlap'
import { MapTrouble, NoRealVolumes, type Ask } from './read/net'
import { lastEdition, overtureSources, worldBuildings, worldNature, worldStreets } from './sources/overture'
import { relief, reliefSource, type ReadPicture } from './sources/relief'
import { brusselsSolids, brusselsStreets, brusselsTrees, regionAt, urbisSource } from './sources/urbis'
import type { Extract, GroundKind, Neighbour, Source } from './types'

export interface Order {
  id: Id
  centre: Globe
  /** Day of the collection: 2026-12-31. */
  today: string
  /** Address of our server that passes the 3D buildings of Brussels on. Null: simpler volumes come instead. */
  relay: string | null
}

/** From below to above on the picture of the ground. */
const LAYERS: readonly GroundKind[] = ['green', 'pavement', 'street', 'water']

/** Asks every map once and puts the answers together. Nothing is estimated here. `progress` goes from 0 to 1. */
export async function collect(ask: Ask, read: ReadPicture, { id, centre, today, relay }: Order, progress?: (share: number) => void, signal?: AbortSignal): Promise<Extract> {
  let [done, started] = [0, 0]
  const step = async <T>(work: Promise<T>): Promise<T> => {
    started++
    const result = await work
    progress?.(++done / Math.max(started, STEPS))
    return result
  }
  const [region, edition] = await Promise.all([step(regionAt(ask, centre, signal)), step(lastEdition(ask, signal))])
  const [inside, outside] = [region !== null, region !== 'all']
  const isOutside = ([x, y]: Point) => !Array.isArray(region) || !region.some((one: Polygon) => contains(one, [x, y]))

  const [ground, nature, solids, streets, trees, volumes, lines] = await Promise.all([
    step(relief(ask, read, centre, signal)),
    step(worldNature(ask, edition, centre, signal)),
    inside && relay ? step(brusselsSolids(ask, relay, centre, signal).catch((error: unknown) => {
      throw error instanceof MapTrouble ? new NoRealVolumes(NO_VOLUMES) : error
    })) : null,
    inside ? step(brusselsStreets(ask, centre, signal)) : [],
    inside ? step(brusselsTrees(ask, centre, signal)) : [],
    step(worldBuildings(ask, edition, centre, signal)),
    outside ? step(worldStreets(ask, edition, centre, signal)) : [],
  ])
  const beyond = <T>(items: T[], at: (item: T) => Point) => (inside ? items.filter((item) => outside && isOutside(at(item))) : items)
  const grounds = [
    ...nature.grounds.filter(({ kind, area }) => kind !== 'pavement' || beyond([area], ({ outer }) => outer[0]!).length > 0),
    ...streets, ...beyond(lines, ({ area }) => area.outer[0]!),
  ]
  /** The official map of Brussels leaves out some monuments. The other map completes it only where it gives a height. */
  const isLacking = ({ height, footprint }: Neighbour) => height !== null && solids!.neighbours.every((one) => overlap(footprint, one.footprint).share < LACKING)
  const sources: Source[] = [
    ...(solids ? [urbisSource('Bâtiments en 3D', 'urbis-solids', solids.edition)] : []),
    ...(inside ? [urbisSource('Rues, trottoirs et arbres de Bruxelles', 'urbis-streets', today)] : []),
    ...overtureSources(edition, !inside ? 'Bâtiments, rues, arbres et eau' : solids && !outside ? 'Espaces verts, eau et quelques monuments' : 'Bâtiments et rues hors de la carte de Bruxelles, espaces verts et eau'),
    { ...reliefSource, edition: today },
  ]
  return {
    format: 1, id, centre, radius: RADIUS, collected: today, sources, relief: ground,
    neighbours: solids ? [...solids.neighbours, ...volumes.filter((one) => (outside && isOutside(one.footprint[0]!.outer[0]!)) || isLacking(one))] : volumes,
    trees: [...trees, ...beyond(nature.trees, ({ at }) => at)],
    grounds: LAYERS.flatMap((kind) => grounds.filter((one) => one.kind === kind)),
    hasDrawnStreets: lines.length > 0,
  }
}

const NO_VOLUMES = "Les vrais volumes de Bruxelles n'arrivent pas. Réessayez plus tard, ou continuez avec des volumes simples."

/** The fewest pieces of work in a collection, so that the progress never goes back. */
const STEPS = 6

/** A building is missing when less than this share of its outline is already covered. */
const LACKING = 0.2
