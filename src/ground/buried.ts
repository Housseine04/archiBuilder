import { capital, elementName, metres, of } from '../core/french'
import { zeroOf } from '../core/ground'
import { sizesOf } from '../core/opening'
import { roomName } from '../core/room-names'
import type { Opening, Point, Project, Room, Slab, Warning } from '../core/types'
import { byId, clean, find, heightOf, known } from '../core/values'
import { pathLength, pointAt } from '../plan'
import { OVERHEAD } from '../plan/floors'
import { contains } from '../plan/polygon'
import { polygonOf } from '../plan/rooms'
import { placesInFront } from '../shapes/in-front'
import { platesOf } from '../shapes/storeys'
import { VISITOR } from '../view/constants'
import { dugAt } from './at'
import { readDig } from './digs'
import { landFrom } from './read'
import { highestOf, landAt } from './surface'

/** Lower than this under the ground, in metres: land is not known more closely. */
const UNDER = 0.01
/** The end of a stair this near in front of a door leads to it, in metres. */
const IN_FRONT = 1.5

/** The doors and the windows of the façades that are wholly under the ground in front of them, without a yard that frees them. */
export function buriedOpenings(project: Project): Warning[] {
  const land = landOf(project)
  if (!land) return []
  const under = Object.values(project.elements).flatMap((opening) => {
    const head = opening.type === 'opening' ? headOf(project, opening) : undefined
    return opening.type === 'opening' && head !== undefined && head < land.highest - UNDER ? [{ opening, head }] : []
  })
  if (under.length === 0) return []
  under.sort((a, b) => byId(a.opening, b.opening))
  const groundAt = dugIn(project, land)
  const inFrontOf = placesInFront(project)
  return under.flatMap(({ opening, head }) => inFrontOf(opening).flatMap(({ at, isOutside }): Warning[] => {
    const ground = isOutside ? groundAt(at) : null
    if (ground === null || head >= ground - UNDER) return []
    return [{
      id: `underground:${opening.id}`, concerns: [opening.id],
      text: `${capital(elementName(project, opening))} est entièrement sous le terrain : son haut est à ${metres(clean(head))}, et le sol devant elle à ${metres(Math.round(ground * 100) / 100)}.`,
    }]
  }).slice(0, 1))
}

/**
 * The doors of the façades that open higher over the ground than a step, with no floor and no stair in front of them: a visitor does not
 * come in there either.
 */
export function doorsInTheAir(project: Project): Warning[] {
  const land = landOf(project)
  const doors = !land ? [] : Object.values(project.elements).filter((element): element is Opening => element.type === 'opening' && element.kind === 'door').sort(byId)
  if (!land || doors.length === 0) return []
  const [groundAt, inFrontOf, plates] = [dugIn(project, land), placesInFront(project), platesOf(project)]
  const ends = Object.values(project.elements).flatMap((stair) => (stair.type !== 'stair' ? [] : ([['from', 0], ['to', pathLength(stair.path)]] as const).flatMap(([end, along]) => {
    const height = heightOf(project, stair[end])
    return height === undefined ? [] : [{ at: pointAt(stair.path, along).at, height }]
  })))
  return doors.flatMap((door) => inFrontOf(door).flatMap(({ at, isOutside }): Warning[] => {
    const [sill, ground] = [sillOf(project, door), isOutside ? groundAt(at) : null]
    if (sill === undefined || ground === null || sill - ground <= VISITOR.step) return []
    const isNear = (height: number) => Math.abs(height - sill) <= VISITOR.step
    const isReached = plates.some(({ polygon, high }) => isNear(high) && contains(polygon, at))
      || ends.some((end) => isNear(end.height) && Math.hypot(end.at[0] - at[0], end.at[1] - at[1]) <= IN_FRONT)
    return isReached ? [] : [{
      id: `in-the-air:${door.id}`, concerns: [door.id],
      text: `${capital(elementName(project, door))} s'ouvre à ${metres(Math.round((sill - ground) * 100) / 100)} au-dessus du sol extérieur, sans marches ni plancher devant elle.`,
    }]
  }).slice(0, 1))
}

/**
 * The terraces that stand on a floor lower than a step under their storey, with the land above that floor: drawn on the earth over a
 * buried slab, they have taken its height.
 */
export function terracesOnBuried(project: Project): Warning[] {
  const land = landOf(project)
  const terraces = !land ? [] : Object.values(project.elements).filter((element): element is Room => element.type === 'room' && element.use === 'terrace').sort(byId)
  if (!land || terraces.length === 0) return []
  const groundAt = dugIn(project, land)
  const slabs = Object.values(project.elements).flatMap((slab) => {
    const [polygon, top] = slab.type === 'slab' ? [polygonOf(slab.outline, slab.holes), heightOf(project, slab.top)] : []
    return polygon && top !== undefined ? [{ slab: slab as Slab, polygon, top }] : []
  })
  return terraces.flatMap((room): Warning[] => {
    const [level, ground] = [heightOf(project, { level: find(project.storeys, room.storey)?.level ?? '' }), groundAt(room.at)]
    if (level === undefined || ground === null) return []
    // The floor of a terrace is the highest one at its mark that is not over the heads.
    const [floor] = slabs.filter(({ slab, polygon, top }) => slab.storey === room.storey && Math.abs(top - level) < OVERHEAD && contains(polygon, room.at)).sort((a, b) => b.top - a.top)
    if (!floor || level - floor.top <= VISITOR.step || ground - floor.top <= UNDER) return []
    return [{
      id: `terrace-under:${room.id}`, concerns: [room.id, floor.slab.id],
      text: `${capital(roomName(project, room))} n'a pas de dalle à elle : elle prend la hauteur ${of(elementName(project, floor.slab))}, à ${metres(Math.round((ground - floor.top) * 100) / 100)} sous le terrain. Si cette dalle est enterrée, posez le repère de la terrasse à côté d'elle, ou tracez la dalle de la terrasse.`,
    }]
  })
}

/** The top of the sill of an opening of a façade. */
function sillOf(project: Project, opening: Opening): number | undefined {
  const wall = find(project.elements, opening.wall)
  const foot = wall?.type === 'wall' && wall.external ? heightOf(project, wall.base) : undefined
  const { sill } = sizesOf(project, opening)
  return foot === undefined || sill === undefined ? undefined : foot + sill
}

function headOf(project: Project, opening: Opening): number | undefined {
  const [sill, { height }] = [sillOf(project, opening), sizesOf(project, opening)]
  return sill === undefined || height === undefined ? undefined : sill + height
}

type LandBefore = NonNullable<ReturnType<typeof landOf>>

/** Finds the ground at a place, at the bottom of what is dug there. Null outside of the land, and where a retaining wall stands. */
function dugIn(project: Project, land: LandBefore): (at: Point) => number | null {
  const digs = (project.settings.ground?.digs ?? []).map((dig) => readDig(project, dig, land.highest + 1))
  const made = { cuts: digs.flatMap(({ cuts }) => cuts), walls: digs.flatMap(({ walls }) => walls) }
  return (at) => dugAt(land.heightAt(at), made, at)
}

/** The land before anything is dug: that of its marks, or the one height that the project gives. */
function landOf({ settings }: Project): { highest: number; heightAt(at: Point): number | undefined } | null {
  const { ground, groundLevel } = settings
  const terrain = ground && ground.marks.length > 0 ? landFrom(ground, { zero: zeroOf(settings) }).terrain : null
  if (terrain) return { highest: highestOf(terrain.surface), heightAt: (at) => (contains(terrain.outline, at) ? landAt(terrain.surface, at) : undefined) }
  const level = groundLevel && known(groundLevel)
  return level === undefined ? null : { highest: level, heightAt: () => level }
}
