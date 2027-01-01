import { capital, elementName } from '../core/french'
import { memo } from '../core/memo'
import { neighbour } from '../core/storeys'
import type { Id, Param, Project, Room, Storey } from '../core/types'
import { find, resolve } from '../core/values'
import { flatten, projectRooms, type Polygon, type RoomShape } from '../plan'
import { contains } from '../plan/polygon'
import { cutMarks, outlines, toneOf } from './cut-marks'
import { symbolOf } from './furniture'
import type { Row } from './label'
import { lookOf, type Look } from './look'
import { missingFor } from './missing'
import { notesFor } from './notes'
import { boxOf, drawingOf, grown, line, words, type Box } from './paper'
import { groundOf, WEIGHT, type Ground } from './place'
import { floorMarks, floorsOf } from './plan-floors'
import { openingLabelAt, openingMarks, openingsOf } from './plan-openings'
import { floorLevel, roomLabel, roomSizes, rowsOfRoom, type PlanRoom } from './plan-rooms'
import { outsideChains, outsideOf } from './plan-sizes'
import { planStorey, type PlanStorey } from './plan-storey'
import { structureCut, structureOf, uncutMarks, type PlanStructure } from './plan-walls'
import { wayMarks, waysOf } from './plan-ways'
import { remakable } from './remake'
import { roomKey, type Around, type KeyedRoom } from './room-key'
import { reachOf, sectionMarks } from './section-marks'
import { space } from './sheets'
import type { Drawing, Mark, NotYet, Spot } from './types'
import { warningAbout, type LeftOut } from './unknown'

/** How far from the drawing the list of the rooms without place for their name can go, in millimetres of paper. */
const NAMES = 60

/** The plan of a storey, cut at the height chosen for the project. Names of doors and windows are shown on request. */
export function planDrawing(project: Project, storeyId: Id, { openingLabels = false } = {}): Drawing | NotYet {
  const id = `plan:${storeyId}` as const
  const storey = find(project.storeys, storeyId)
  const title = storey ? `Plan ${storey.name}` : 'Plan'
  const { scales: { plan: scale }, planCut } = project.settings
  const missing = [...(storey ? [] : ["Cet étage n'existe plus."]), ...missingFor('plan', project.settings)]
  if (!storey || scale === null || planCut === null) return { id, title, missing }

  const mm = 1000 / scale
  const look = lookOf(project.settings.style)
  const plan = planStorey(project, storey, planCut, mm)
  const { of, onPaper, shape } = plan
  const rooms = projectRooms(project)
  const { structure, cut, uncut, openings, floors, floorLines, ways, circulation, outside } = geometryOf(plan, rooms)

  const furniture = look.hides.has('furniture') ? []
    : of('item').flatMap((item) => symbolOf(item) ?? []).map(({ points, closed }) => line('furniture', onPaper(points), closed))
  const walls = [...cutMarks(cut, look.cut), ...uncut]
  const floorShown = look.hides.has('finishes') ? floorLines.filter(({ ink }) => ink !== 'finish') : floorLines
  const openingLines = openings.flatMap((opening) => openingMarks(project, opening, onPaper, { hasLeaves: !look.hides.has('doors'), tone: toneOf(look.cut) }))
  const building = [...walls, ...floorShown, ...openingLines, ...circulation]
  if (building.length === 0) return { id, title, missing: ["Cet étage n'a encore rien à dessiner."] }

  // Texts go where the drawing leaves room for them.
  const box = boxOf(building)
  const onFloor = groundOf(box)
  const allLines = groundOf(box)
  for (const one of [onFloor, allLines]) one.add([...furniture, ...floorShown], WEIGHT.furniture)
  allLines.add(building, WEIGHT.opening)
  const dimensions = look.dimensions.show === 'none' ? [] : outsideChains(outside, box, { lines: onFloor, figures: allLines }, mm, look)
  const around = boxOf([...building, ...dimensions])
  const sheet = grown(around, NAMES * Math.max(1, look.texts))
  const ground = groundOf(sheet)
  ground.add(walls, WEIGHT.wall)
  ground.add(floorShown, WEIGHT.floor)
  ground.add(furniture, WEIGHT.furniture)
  ground.add(openingLines, WEIGHT.opening)
  ground.add(circulation, WEIGHT.stair)
  const texts = groundOf(sheet)
  const placed = (marks: Mark[]): Mark[] => {
    for (const one of [ground, texts]) one.add(marks, WEIGHT.text)
    return marks
  }

  ground.add(dimensions, WEIGHT.opening)
  placed(dimensions.filter(({ kind }) => kind === 'text'))
  const { font, size: { label } } = look
  const labels = openingLabels ? openings.flatMap((opening) => {
    if (!opening.opening.name) return []
    const { at, out: [ox, oy] } = openingLabelAt(opening)
    const [[x, y]] = onPaper([at]) as [Spot]
    return placed([words('text', [x + ox * 4, y + oy * 4 - label * 0.36], opening.opening.name, label, { font })])
  }) : []
  const planRooms = of('room').map((room): PlanRoom => {
    const { boundary = null, area = null } = rooms.get(room.id) ?? {}
    return { room, boundary: boundary && shape(boundary), area, at: onPaper([room.at])[0]! }
  })
  const names = placed(nameMarks(planRooms, ground, structureLines(plan, structure, box), { building: box, drawn: around, near: sheet, largest: largestOf(project, look) }, look))
  const levels = look.hides.has('levels') ? [] : floors.flatMap(({ height, polygons }) => {
    const largest = height === undefined ? undefined : levelPlace(planRooms, polygons.map(shape))
    return largest ? placed(floorLevel(height!, largest.boundary, largest.at, ground, look)) : []
  })
  const symbols = groundOf(box)
  symbols.add(furniture, WEIGHT.furniture)
  const sizes = look.dimensions.show === 'all' ? planRooms.flatMap((room) => roomSizes(room, { all: ground, furniture: symbols, texts }, mm, look)) : []

  const drawn = [...building, ...furniture, ...labels, ...names, ...levels, ...sizes, ...dimensions]
  const sections = look.hides.has('section-marks') ? [] : sectionMarks(project, mm, box, boxOf(drawn), look)
  const shown = [
    ...plan.elements.filter((element) => element.storey === storey.id),
    ...ways.arriving, ...ways.lifts, ...of('slab', neighbour(project, storey, 1)?.id ?? ''),
  ]
  const notes = notesFor(project, {
    elements: new Set(shown.map((element) => element.id)), storeys: new Set([storey.id]), levels: new Set([storey.level]),
  }, leftOut(plan, structure))
  const drawing = drawingOf({ id, title, scale, notes }, [...drawn, ...sections])
  return remakable(drawing, project, 'plan', (other) => planDrawing(other, storeyId, { openingLabels }))
}

const kept = memo<Storey, ReturnType<typeof makeGeometry>>()

/** What the plane cuts and what it shows, on paper. It does not depend on the style, so choosing one is quick. */
function geometryOf(plan: PlanStorey, rooms: ReadonlyMap<Id, RoomShape>) {
  const { project: { elements, globals, levels, storeys, assemblies, settings }, storey, cut, mm } = plan
  return kept(storey, [elements, globals, levels, storeys, assemblies, settings.areaRule, cut, mm], () => makeGeometry(plan, rooms))
}

function makeGeometry(plan: PlanStorey, rooms: ReadonlyMap<Id, RoomShape>) {
  const { project, of } = plan
  const boundariesOf = (use: Room['use']) => of('room').filter((room) => room.use === use).flatMap((room) => rooms.get(room.id)?.boundary ?? [])
  const structure = structureOf(plan)
  const openings = openingsOf(project, structure.walls, plan.cut)
  const [floors, ways] = [floorsOf(plan), waysOf(plan)]
  return {
    structure, openings, floors, ways,
    cut: structureCut(plan, structure, openings.filter(({ at }) => at === 'open').map(({ polygon }) => polygon)),
    uncut: uncutMarks(plan, structure),
    floorLines: floorMarks(plan, floors, boundariesOf('terrace'), [...structure.solid, ...structure.low]),
    circulation: wayMarks(plan, ways),
    outside: outsideOf(project, structure, openings, boundariesOf('interior')),
  }
}

/** The outlines of the walls, doors included. */
function structureLines({ onPaper, shape }: PlanStorey, { walls, thin }: PlanStructure, box: Box): Ground {
  const ground = groundOf(box)
  ground.add([...outlines('cut', walls.map((wall) => shape(wall.shape.outline))), ...thin.map(({ path }) => line('cut', onPaper(flatten(path, false))))], WEIGHT.wall)
  return ground
}

/** The name and area of every room: in it, or in a list beside the building with a number in the room. */
function nameMarks(rooms: readonly PlanRoom[], ground: Ground, walls: Ground, around: Around, look: Look): Mark[] {
  const keyed: KeyedRoom[] = []
  const marks = rooms.flatMap((room) => {
    const rows = rowsOfRoom(room, look)
    if (!hasRows(rows)) return []
    const label = roomLabel(room, rows, ground, walls)
    if (!label) keyed.push({ room, rows })
    ground.add(label ?? [], WEIGHT.text)
    return label ?? []
  })
  return [...marks, ...roomKey(keyed, ground, around, look)]
}

/** The place that the sheet leaves for a plan, without the marks of the sections around it. */
function largestOf({ settings: { sheetFormat, style } }: Project, look: Look): Spot | null {
  if (!sheetFormat) return null
  const [width, height] = space(sheetFormat, style?.block?.place)
  return [width - 2 * reachOf(look), height - 2 * reachOf(look)]
}

const hasRows = (rows: readonly Row[]): rows is [Row, ...Row[]] => rows.length > 0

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
