import { capital, elementName, elementNames, metres } from '../core/french'
import type { Point, Project, Wall, Warning } from '../core/types'
import { byId, find, groupBy, heightOf } from '../core/values'
import { lineAt } from '../plan/strip'
import { joinedWalls } from '../plan/walls'
import { heightAt, heightsAlong } from '../roofs'
import { roofsOver, type RoofOver } from './roofs'

/** An opening lower than this over a wall is not seen, in metres. */
const CLOSED = 0.01

/** How the warnings about them are named, before the name of the roof. */
export const OPEN_UNDER = 'open-under:'

/** A wall that ends under the sloped roof of its storey, and the most that stays open between the two, in metres. */
export interface OpenWall {
  wall: Wall
  roof: RoofOver
  gap: number
}

/** Those of some walls that the sloped roof of their storey does not close. A roof that is not built yet leaves nothing to say. */
export function openUnderRoofs(project: Project, walls: readonly Wall[]): OpenWall[] {
  const roofs = walls.length === 0 ? [] : roofsOver(project)
  return walls.flatMap((wall) => roofs.filter(({ storey }) => storey === wall.storey)
    .map((roof) => ({ wall, roof, gap: gapOver(project, wall, roof) })).filter(({ gap }) => gap > CLOSED).slice(0, 1))
}

/**
 * The most that is open over a wall from one of its faces to the other. Under the eaves, the underside of a roof can be over the inside
 * face of a wall and under its outside face: nothing is open there.
 */
function gapOver(project: Project, wall: Wall, { ceiling }: RoofOver): number {
  const { walls, bodies } = joinedWalls(project, wall.storey)
  const [top, body] = [heightOf(project, wall.top), bodies[walls.findIndex(({ id }) => id === wall.id)]]
  if (top === undefined || !body) return 0
  const faces = body.strips.map((strip) => [lineAt(strip, body.offsets[0]!), lineAt(strip, body.offsets.at(-1)!)])
  const gaps = faces.flatMap(([left, right]) => left!.slice(1).flatMap((_, k) => {
    const sides = [left!, right!].map((line) => [line[k]!, line[k + 1]!] as const)
    // The underside is highest where it changes its slope over one of the faces, or at an end.
    const stops = [0, 1, ...sides.flatMap(([from, to]) => heightsAlong(ceiling, from, to).flatMap((part) => [part.from, part.to].map((place) => place / lengthOf(from, to))))].sort((a, b) => a - b)
    return [...stops, ...stops.slice(1).map((stop, i) => (stop + stops[i]!) / 2)].map((part) => {
      const heights = sides.flatMap(([from, to]) => heightAt(ceiling, [from[0] + (to[0] - from[0]) * part, from[1] + (to[1] - from[1]) * part]) ?? [])
      return heights.length === 0 ? 0 : Math.min(...heights) - top
    })
  }))
  return Math.max(0, ...gaps)
}

const lengthOf = (from: Point, to: Point) => Math.hypot(to[0] - from[0], to[1] - from[1])

/**
 * The outside walls that a sloped roof leaves open, roof by roof: a gable that was never taken up to it, or one that a change of the slope
 * left behind. Nothing moves them by itself.
 */
export function openWalls(project: Project): Warning[] {
  const all = Object.values(project.elements)
  if (!all.some((element) => element.type === 'roof' && Object.keys(element.slopes).length > 0)) return []
  const open = openUnderRoofs(project, all.filter((element): element is Wall => element.type === 'wall' && element.external).sort(byId))
  return [...groupBy(open, ({ roof }) => roof.id)].map(([roof, own]) => ({
    id: `${OPEN_UNDER}${roof}`,
    text: `${capital(elementNames(project, own.map(({ wall }) => wall)))} ${own.length > 1 ? "s'arrêtent" : "s'arrête"} sous ${elementName(project, find(project.elements, roof)!)} : `
      + `il reste jusqu'à ${metres(Math.round(Math.max(...own.map(({ gap }) => gap)) * 100) / 100)} de vide au-dessus.`,
    concerns: [...own.map(({ wall }) => wall.id), roof],
  }))
}
