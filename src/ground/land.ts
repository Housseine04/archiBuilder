import { decimal } from '../core/french'
import { isLeftToMaps, zeroOf } from '../core/ground'
import type { OutputId, Point, Project } from '../core/types'
import { known } from '../core/values'
import { region } from '../draw/region'
import { area, boxOf, type Polygon } from '../plan/polygon'
import { platesOf } from '../shapes/storeys'
import { FAR, SHOWN } from './constants'
import { heightOn } from './plane'
import { readGround } from './read'
import { highestOf, landAt } from './surface'
import type { Cut, Ground, GroundReading, Land, LandMark, Place, Relief, Terrain } from './types'
import { createDigger, type Beyond } from './volume'

interface Found {
  terrain: Terrain
  beyond: Beyond | undefined
  notes: string[]
}

/**
 * Gives the ground of a project, or undefined when it is the same as the last time. Null: nothing says how high it is and no floor lies
 * under it, so that a flat ground is enough. `changed` lists the outputs that a change listed, and spares the work when the ground is not
 * among them. `relief` is that of the surroundings: it counts where the architect drew the land without any height, as in the drawings (`landOf` of src/draw/land.ts).
 */
export type Landscaper = (project: Project, changed?: readonly OutputId[], relief?: Relief) => Land | null | undefined

export async function createLandscaper(): Promise<Landscaper> {
  const dig = await createDigger()
  let before: string | undefined
  let last: Relief | undefined
  return (project, changed, relief) => {
    const { ground, groundLevel } = project.settings
    // Without a word about the land, the core does not follow what digs it.
    const isFollowed = ground !== undefined || known(groundLevel) !== undefined
    if (before !== undefined && isFollowed && changed && !changed.includes('ground') && relief === last) return undefined
    last = relief
    const all = findLand(project, relief)
    const found = all && { ...all, terrain: { ...all.terrain, cuts: takingEarth(all.terrain) } }
    const now = JSON.stringify(found)
    if (now === before) return undefined
    before = now
    if (!found) return null
    const { terrain, beyond, notes } = found
    const { surface, outline } = terrain
    const volumes = dig(terrain, beyond)
    return {
      earth: volumes.earth, beyond: volumes.beyond, walls: volumes.walls.map(({ volume }) => volume),
      surface, outline, level: typeof beyond === 'number' ? beyond : null, foot: footOf(project, terrain), dug: dugIn(terrain), notes,
    }
  }
}

function findLand(project: Project, relief: Relief | undefined): Found | null {
  const { ground, groundLevel } = project.settings
  const level = known(groundLevel)
  const sea = { zero: zeroOf(project.settings) }
  const shownAt = `Sol montré au niveau ${decimal(level ?? 0)}`
  const problems: string[] = []
  if (ground) {
    const isSilent = ground.marks.length === 0
    const isMapped = relief !== undefined && isLeftToMaps(project.settings)
    const given = readGround(project, isSilent && level !== undefined ? flat(ground, level) : ground, isMapped ? { ...sea, relief } : sea)
    if (given.terrain) return { terrain: given.terrain, beyond: level ?? 'land', notes: [...(isMapped ? ["Sol montré d'après la carte : ses hauteurs ne sont pas données."] : []), ...notesOf(given)] }
    problems.push(...given.problems)
    // What is dug is shown even so.
    const level0 = readGround(project, flat(ground, level ?? SHOWN), sea)
    if (level0.terrain) return { terrain: level0.terrain, beyond: level ?? SHOWN, notes: [...new Set([`${shownAt} : ses hauteurs manquent.`, ...problems, ...notesOf(level0)])] }
  }
  const everywhere = readGround(project, flat({ outline: { points: around(project) }, marks: [], digs: [] }, level ?? SHOWN), sea)
  const { terrain } = everywhere
  if (!terrain || (!ground && level === undefined && !terrain.cuts.some(({ by }) => by === 'air'))) return null
  return { terrain, beyond: undefined, notes: [...(level === undefined ? [`${shownAt} : sa hauteur n'est pas donnée.`] : []), ...problems, ...notesOf(everywhere)] }
}

/** In metres and square metres: less is the trace of a calculation. */
const NOTHING = 1e-6

/** Without what stands in a room, where there is no earth anyway: a partition that moves then leaves the land as it is. */
function takingEarth({ cuts, surface }: Terrain): Cut[] {
  const highest = highestOf(surface)
  // The air over the steps of a stair begins on a slope: it holds what stands above its highest place.
  const rooms = cuts.filter(({ by }) => by === 'air').map((cut) => ({ ...cut, box: boxOf(cut.polygon.outer), from: Math.max(...cut.polygon.outer.map((at) => heightOn(cut.bottom, at))) }))
  const isIn = ({ polygon, bottom: [, , low], high }: Cut) => {
    const own = boxOf(polygon.outer)
    return rooms.some((room) => room.from <= low + NOTHING && room.high >= Math.min(high, highest) - NOTHING
      && own.minX >= room.box.minX - NOTHING && own.maxX <= room.box.maxX + NOTHING && own.minY >= room.box.minY - NOTHING && own.maxY <= room.box.maxY + NOTHING
      && region([polygon], [room.polygon]).reduce((sum, part) => sum + area(part), 0) < NOTHING)
  }
  return cuts.filter((cut) => cut.by !== 'building' || !isIn(cut))
}

function notesOf({ problems, incomplete }: GroundReading): string[] {
  const count = incomplete.length
  return [...problems, ...(count > 0 ? [`Il manque une valeur à ${count === 1 ? 'un élément qui touche' : `${count} éléments qui touchent`} le sol : la terre est montrée à ${count === 1 ? 'sa' : 'leur'} place.`] : [])]
}

/** The same outline and the same digs in a ground of one height. */
function flat(ground: Ground, height: number): Ground {
  const mark: LandMark = { id: 'flat', kind: 'point', at: ground.outline.points[0]!, height: { above: 'zero', value: { status: 'confirmed', value: height, origin: { kind: 'architect' } } } }
  return { ...ground, marks: [mark] }
}

/** A square around the building. It moves with it in long steps, so that the ground is not made again for every change. */
function around(project: Project): Point[] {
  const places = Object.values(project.elements).flatMap((element) => ('path' in element ? element.path.points : 'outline' in element ? element.outline.points : []))
  const { minX, minY, maxX, maxY } = boxOf(places.length > 0 ? places : [[0, 0]])
  const [x, y] = [minX + maxX, minY + maxY].map((sum) => Math.round(sum / 2 / STRIDE) * STRIDE) as [number, number]
  return [[x - FAR, y - FAR], [x + FAR, y - FAR], [x + FAR, y + FAR], [x - FAR, y + FAR]]
}
const STRIDE = 50

function footOf(project: Project, { cuts, surface, outline }: Terrain): Land['foot'] {
  const buried = cuts.filter(({ by }) => by !== 'dig')
  const parts = [buried, platesOf(project), [{ polygon: outline }]].find((list) => list.length > 0)!
  const heights = parts.flatMap(({ polygon }) => polygon.outer).map((at) => landAt(surface, at)).filter((height) => height !== undefined)
  return { low: Math.min(...heights), high: Math.max(...heights) }
}

function dugIn({ cuts, surface }: Terrain): Land['dug'] {
  const places = cuts.filter(({ by }) => by === 'dig').flatMap(({ polygon, bottom }) => polygon.outer.flatMap((at): Place[] => {
    const land = landAt(surface, at)
    return [[...at, heightOn(bottom, at)], ...(land === undefined ? [] : [[...at, land] as const])]
  }))
  if (places.length === 0) return null
  const [low, high] = [Math.min, Math.max].map((most) => [0, 1, 2].map((axis) => most(...places.map((place) => place[axis]!))) as unknown as Place)
  return { from: low!, to: high! }
}
