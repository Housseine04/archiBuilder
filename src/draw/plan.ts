import { capital, elementName } from '../core/french'
import type { Id, Param, Project } from '../core/types'
import { find, resolve } from '../core/values'
import { flatten, projectRooms, type Polygon } from '../plan'
import { contains } from '../plan/polygon'
import { outlines } from './cut-marks'
import { symbolOf } from './furniture'
import { notesFor } from './notes'
import { boxOf, drawingOf, grown, line, words } from './paper'
import { TEXT } from './pens'
import { groundOf, WEIGHT } from './place'
import { floorMarks, floorsOf } from './plan-floors'
import { openingLabelAt, openingMarks, openingsOf } from './plan-openings'
import { floorLevel, roomLabel, roomSizes, type PlanRoom } from './plan-rooms'
import { outsideChains } from './plan-sizes'
import { planStorey, type PlanStorey } from './plan-storey'
import { structureMarks, structureOf, type PlanStructure } from './plan-walls'
import { wayMarks, waysOf } from './plan-ways'
import { neighbour } from './project'
import { remakable } from './remake'
import { sectionMarks } from './section-marks'
import type { Drawing, Mark, NotYet, Spot } from './types'
import { warningAbout, type LeftOut } from './unknown'

/** How far from the drawing the names of rooms without place can go, in millimetres of paper. */
const NAMES = 40

/** The plan of a storey, cut at the height chosen for the project. Names of doors and windows are shown on request. */
export function planDrawing(project: Project, storeyId: Id, { openingLabels = false } = {}): Drawing | NotYet {
  const id = `plan:${storeyId}` as const
  const storey = find(project.storeys, storeyId)
  const title = storey ? `Plan ${storey.name}` : 'Plan'
  const { scales: { plan: scale }, planCut } = project.settings
  const missing = [
    ...(storey ? [] : ["Cet étage n'existe plus."]),
    ...(scale === null ? ["Choisissez l'échelle des plans."] : []),
    ...(planCut === null ? ['Choisissez la hauteur à laquelle les plans sont coupés.'] : []),
  ]
  if (!storey || scale === null || planCut === null) return { id, title, missing }

  const mm = 1000 / scale
  const plan = planStorey(project, storey, planCut, mm)
  const { of, onPaper, shape } = plan
  const rooms = projectRooms(project)
  const boundariesOf = (use: PlanRoom['room']['use']) => of('room').filter((room) => room.use === use).flatMap((room) => rooms.get(room.id)?.boundary ?? [])

  const structure = structureOf(plan)
  const openings = openingsOf(project, structure.walls, planCut)
  const floors = floorsOf(plan)
  const ways = waysOf(plan)
  const cut = structureMarks(plan, structure, openings.filter(({ at }) => at === 'open').map(({ polygon }) => polygon))
  const floorLines = floorMarks(plan, floors, boundariesOf('terrace'), [...structure.solid, ...structure.low])
  const openingLines = openings.flatMap((opening) => openingMarks(project, opening, onPaper))
  const circulation = wayMarks(plan, ways)
  const items = of('item').flatMap((item) => symbolOf(item) ?? []).map(({ points, closed }) => line('furniture', onPaper(points), closed))
  const building = [...cut, ...floorLines, ...openingLines, ...circulation]
  if (building.length === 0) return { id, title, missing: ["Cet étage n'a encore rien à dessiner."] }

  // Texts go where the drawing leaves room for them.
  const box = boxOf(building)
  const dimensions = outsideChains(project, structure.walls, openings, boundariesOf('interior'), box, mm)
  const around = boxOf([...building, ...dimensions])
  const ground = groundOf(grown(around, NAMES))
  ground.add(cut, WEIGHT.wall)
  ground.add(floorLines, WEIGHT.floor)
  ground.add(items, WEIGHT.furniture)
  ground.add(openingLines, WEIGHT.opening)
  ground.add(circulation, WEIGHT.stair)
  const placed = (marks: Mark[]): Mark[] => {
    ground.add(marks, WEIGHT.text)
    return marks
  }

  ground.add(dimensions, WEIGHT.floor)
  placed(dimensions.filter(({ kind }) => kind === 'text'))
  const labels = openingLabels ? openings.flatMap((opening) => {
    if (!opening.opening.name) return []
    const { at, out: [ox, oy] } = openingLabelAt(opening)
    const [[x, y]] = onPaper([at]) as [Spot]
    return placed([words('text', [x + ox * 4, y + oy * 4 - TEXT.label * 0.36], opening.opening.name, TEXT.label)])
  }) : []
  const planRooms = of('room').map((room): PlanRoom => {
    const { boundary = null, area = null } = rooms.get(room.id) ?? {}
    return { room, boundary: boundary && shape(boundary), area, at: onPaper([room.at])[0]! }
  })
  const walls = groundOf(box)
  walls.add([...outlines('cut', structure.walls.map((wall) => shape(wall.shape.outline))), ...structure.thin.map(({ path }) => line('cut', onPaper(flatten(path, false))))], WEIGHT.wall)
  const names = planRooms.flatMap((room) => placed(roomLabel(room, ground, walls, around, grown(around, NAMES))))
  const levels = floors.flatMap(({ height, polygons }) => {
    const largest = height === undefined ? undefined : levelPlace(planRooms, polygons.map(shape))
    return largest ? placed(floorLevel(height!, largest.boundary, largest.at, ground)) : []
  })
  const sizes = planRooms.flatMap((room) => roomSizes(room, ground, mm))

  const drawn = [...building, ...items, ...labels, ...names, ...levels, ...sizes, ...dimensions]
  const shown = [
    ...plan.elements.filter((element) => element.storey === storey.id),
    ...ways.arriving, ...ways.lifts, ...of('slab', neighbour(project, storey, 1)?.id ?? ''),
  ]
  const notes = notesFor(project, {
    elements: new Set(shown.map((element) => element.id)), storeys: new Set([storey.id]), levels: new Set([storey.level]),
  }, leftOut(plan, structure))
  const drawing = drawingOf({ id, title, scale, notes }, [...drawn, ...sectionMarks(project, mm, box, boxOf(drawn))])
  return remakable(drawing, project, 'plan', (other) => planDrawing(other, storeyId, { openingLabels }))
}

/** The largest room that stands on a floor, to write its level there. A terrace only when there is no room inside. */
function levelPlace(rooms: readonly PlanRoom[], floor: Polygon[]): { boundary: Polygon; at: Spot } | undefined {
  const on = rooms.filter(({ boundary, at }) => boundary && floor.some((polygon) => contains(polygon, at)))
  const isOutside = ({ room }: PlanRoom) => Number(room.use === 'terrace')
  const largest = on.sort((a, b) => isOutside(a) - isOutside(b) || (b.area ?? 0) - (a.area ?? 0))[0]
  return largest && { boundary: largest.boundary!, at: largest.at }
}

/** Openings without a place, or that do not fit in their wall, and items that the library does not know. */
function leftOut({ project, storey, elements }: PlanStorey, { walls, thin }: PlanStructure): LeftOut[] {
  const cut = new Set(walls.flatMap(({ shape }) => shape.openings.map(({ id }) => id)))
  return elements.filter((element) => element.storey === storey.id).flatMap((element): LeftOut[] => {
    const { id } = element
    const named = capital(elementName(project, element))
    if (element.type === 'item') return symbolOf(element) ? [] : [{ id, reason: `${named} n'est pas dessiné : son modèle n'existe pas dans la bibliothèque.` }]
    if (element.type !== 'opening' || cut.has(id)) return []
    const isUnknown = (...params: Param[]) => params.some((param) => resolve(project, param) === undefined)
    if (isUnknown(element.position, element.width) || thin.some((wall) => wall.id === element.wall)) return [{ id }]
    return isUnknown(element.sill, element.height) ? [] : [{ id, reason: warningAbout(project, id) ?? `${named} n'a pas de place dans son mur.` }]
  })
}
