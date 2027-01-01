import { capital, nounOf } from './core/french'
import { standsOnLevel } from './core/foot'
import { sizesOf } from './core/opening'
import type { Id, Opening, Param, Point, Project, Roof, RoofOpening } from './core/types'
import { clean, find, heightOf, resolve } from './core/values'
import { pointAt } from './plan'
import { roofOf, type Spot } from './roofs'
import { dormerWindows, type DormerWindow } from './shapes/dormers'
import { floorsOf, floorUnder, placesInFront, type Floor, type InFront } from './shapes/in-front'
import { isSloped } from './shapes/roofs'

/** A door or a window of the building. `of` is the element that has it. Lengths in metres, null while they are not known. */
export interface OpeningLine {
  id: Id
  of: Id
  storey: Id
  name: string
  type: string
  width: number | null
  height: number | null
  /** From the floor beside it, or under it for a roof window, to its lowest edge. */
  sill: number | null
}

/** How far behind the front of a dormer the floor is looked for, in metres. */
const INSIDE = 0.1

const orNull = (value: number | undefined) => (value === undefined ? null : clean(value))

/** Every door and window, those of the roofs and of their dormers included. */
export function openingLines(project: Project): OpeningLine[] {
  const [floors, inFrontOf] = [floorsOf(project), placesInFront(project)]
  return Object.values(project.elements).flatMap((element): OpeningLine[] => {
    if (element.type === 'opening') return [ofWall(project, element, floors, inFrontOf(element))]
    return element.type === 'roof' && isSloped(element) ? ofRoof(project, element, floors) : []
  })
}

function ofWall(project: Project, opening: Opening, floors: readonly Floor[], places: readonly InFront[]): OpeningLine {
  const { id, storey, name = '' } = opening
  const { sill, height } = sizesOf(project, opening)
  return { id, of: id, storey, name, type: capital(nounOf(opening).one), width: orNull(resolve(project, opening.width)), height: orNull(height), sill: orNull(overFloor(project, opening, sill, floors, places)) }
}

function overFloor(project: Project, opening: Opening, sill: number | undefined, floors: readonly Floor[], places: readonly InFront[]): number | undefined {
  const wall = find(project.elements, opening.wall)
  const foot = wall?.type === 'wall' ? heightOf(project, wall.base) : undefined
  if (sill === undefined) return undefined
  if (foot === undefined) return standsOnLevel(project, opening) ? sill : undefined
  const inside = places.filter(({ isOutside }) => !isOutside)
  const floor = floorUnder(project, floors, (inside.length > 0 ? inside : places).map(({ at }) => at), foot + sill, opening.storey)
  return floor === undefined ? undefined : foot + sill - floor
}

function ofRoof(project: Project, roof: Roof, floors: readonly Floor[]): OpeningLine[] {
  const answer = roofOf(project, roof)
  const windows = answer.ok ? answer.made.windows : []
  const fronts = answer.ok ? dormerWindows(project, roof, answer.made.dormers).windows : []
  /** It follows from the slopes, so it is given to the centimetre. */
  const over = ([x, y]: Point, height: number) => {
    const floor = floorUnder(project, floors, [[x, y]], height, roof.storey)
    return floor === undefined ? null : Math.round((height - floor) * 100) / 100
  }
  const line = ({ id, name = '' }: RoofOpening, type: string, width: Param, height: Param, sill: number | null): OpeningLine =>
    ({ id: `${roof.id}:${id}`, of: roof.id, storey: roof.storey, name, type, width: orNull(resolve(project, width)), height: orNull(resolve(project, height)), sill })
  return (roof.openings ?? []).flatMap((one): OpeningLine[] => {
    if (one.kind === 'window') {
      const corners = windows.find(({ id }) => id === one.id)?.inside
      return [line(one, 'Fenêtre de toit', one.width, one.length, corners ? over(middleOf(corners), Math.min(...corners.map(([, , z]) => z))) : null)]
    }
    const front = fronts.find(({ dormer }) => dormer.id === one.id)
    return one.window ? [line(one, 'Fenêtre de lucarne', one.window.width, one.window.height, front ? over(behind(front), front.hole.low) : null)] : []
  })
}

const middleOf = (corners: readonly Spot[]): Point =>
  [corners.reduce((sum, [x]) => sum + x, 0) / corners.length, corners.reduce((sum, [, y]) => sum + y, 0) / corners.length]

/** Behind the window of a dormer, which is on the left of its front. */
function behind({ hole: { path, from, to }, walls }: DormerWindow): Point {
  const { at: [x, y], direction: [dx, dy] } = pointAt(path, (from + to) / 2)
  return [x - dy * (walls + INSIDE), y + dx * (walls + INSIDE)]
}
