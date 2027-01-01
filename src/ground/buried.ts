import { capital, elementName, metres } from '../core/french'
import { zeroOf } from '../core/ground'
import { sizesOf } from '../core/opening'
import type { Opening, Point, Project, Warning } from '../core/types'
import { byId, clean, find, heightOf, known } from '../core/values'
import { contains } from '../plan/polygon'
import { placesInFront } from '../shapes/in-front'
import { dugAt } from './at'
import { readDig } from './digs'
import { landFrom } from './read'
import { highestOf, landAt } from './surface'

/** Lower than this under the ground, in metres: land is not known more closely. */
const UNDER = 0.01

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
  const digs = (project.settings.ground?.digs ?? []).map((dig) => readDig(project, dig, land.highest + 1))
  const made = { cuts: digs.flatMap(({ cuts }) => cuts), walls: digs.flatMap(({ walls }) => walls) }
  const inFrontOf = placesInFront(project)
  return under.flatMap(({ opening, head }) => inFrontOf(opening).flatMap(({ at, isOutside }): Warning[] => {
    const ground = isOutside ? dugAt(land.heightAt(at), made, at) : null
    if (ground === null || head >= ground - UNDER) return []
    return [{
      id: `underground:${opening.id}`, concerns: [opening.id],
      text: `${capital(elementName(project, opening))} est entièrement sous le terrain : son haut est à ${metres(clean(head))}, et le sol devant elle à ${metres(Math.round(ground * 100) / 100)}.`,
    }]
  }).slice(0, 1))
}

function headOf(project: Project, opening: Opening): number | undefined {
  const wall = find(project.elements, opening.wall)
  const foot = wall?.type === 'wall' && wall.external ? heightOf(project, wall.base) : undefined
  const { sill, height } = sizesOf(project, opening)
  return foot === undefined || sill === undefined || height === undefined ? undefined : foot + sill + height
}

/** The land before anything is dug: that of its marks, or the one height that the project gives. */
function landOf({ settings }: Project): { highest: number; heightAt(at: Point): number | undefined } | null {
  const { ground, groundLevel } = settings
  const terrain = ground && ground.marks.length > 0 ? landFrom(ground, { zero: zeroOf(settings) }).terrain : null
  if (terrain) return { highest: highestOf(terrain.surface), heightAt: (at) => (contains(terrain.outline, at) ? landAt(terrain.surface, at) : undefined) }
  const level = groundLevel && known(groundLevel)
  return level === undefined ? null : { highest: level, heightAt: () => level }
}
