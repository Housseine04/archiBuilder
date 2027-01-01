import { capital, elementName } from '../core/french'
import { memo } from '../core/memo'
import { sizesOf } from '../core/opening'
import { neighbour } from '../core/storeys'
import type { Id, Param, Project, Room, Storey } from '../core/types'
import { find, known, resolve } from '../core/values'
import { flatten, projectRooms, type Polygon, type RoomShape } from '../plan'
import { area as areaOf, contains } from '../plan/polygon'
import { uncovered } from './clip'
import { cutMarks, ONE_CURVE, outlines, toneOf } from './cut-marks'
import { withoutDoubles } from './doubles'
import { areaOf as areaOfItem, symbolOf } from './furniture'
import type { Row } from './label'
import { lookOf, type Look } from './look'
import { missingFor } from './missing'
import { notesFor } from './notes'
import { boxOf, drawingOf, grown, line, words, type Box } from './paper'
import { groundOf, WEIGHT, type Ground } from './place'
import { floorEdges, floorsOf, voidMarks } from './plan-floors'
import { openingLabelAt, openingMarks, openingsOf } from './plan-openings'
import { floorLevel, roomLabel, roomSizes, rowsOfRoom, type PlanRoom } from './plan-rooms'
import { headroomMarks, roofLeftOut, roofsOf } from './plan-roofs'
import { outsideChains, outsideOf } from './plan-sizes'
import { planStorey, type PlanStorey } from './plan-storey'
import { waitingMarks, waitingNames, waitingOpenings } from './plan-waiting'
import { structureCut, structureOf, uncutMarks, type PlanStructure } from './plan-walls'
import { wayMarks, waysOf } from './plan-ways'
import { isPresented, plainMarks } from './presentation'
import { remakable } from './remake'
import { region } from './region'
import { roomKey, type Around, type KeyedRoom } from './room-key'
import { reachOf, sectionMarks } from './section-marks'
import { space, TURNS } from './sheets'
import { tooLargeFor } from './too-large'
import type { Drawing, Mark, NotYet, Spot } from './types'
import { warningAbout, type LeftOut } from './unknown'

/** How far from the drawing the list of the rooms without place for their name can go, in millimetres of paper. */
const NAMES = 60
/** White space between the name of a void and its cross, in millimetres of paper. */
const AIR = 1
/** From where the architect named a room to the level of its floor: under the name rather than over it. In millimetres of paper. */
const UNDER_NAME = 4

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
  const { structure, cut, uncut, openings, waiting, floors, floorLines, voids, ways, circulation, stairs, outside, roofs } = geometryOf(plan, rooms)
  const covers = roofs.covers.map(shape)

  const furniture = look.hides.has('furniture') ? []
    : uncovered(of('item').flatMap((item) => symbolOf(item) ?? []).map(({ points, closed }) => line('furniture', onPaper(points), closed)), covers)
  const walls = [...cutMarks(cut, look.cut, covers, ONE_CURVE * mm), ...cutMarks(roofs.cut, look.cut), ...uncut, ...roofs.marks]
  const floorShown = look.hides.has('finishes') ? floorLines.filter(({ ink }) => ink !== 'finish') : floorLines
  const openingLines = uncovered([
    ...openings.flatMap((opening) => openingMarks(project, opening, onPaper, { hasLeaves: !look.hides.has('doors'), tone: toneOf(look.cut), structure: look.cut.colour })),
    ...(isPresented(project) ? [] : waitingMarks(waiting, onPaper)),
  ], covers)
  const building = withoutDoubles([...walls, ...floorShown, ...openingLines, ...circulation])
  if (building.length === 0) return { id, title, missing: ["Cet étage n'a encore rien à dessiner."] }

  // Texts go where the drawing leaves room for them.
  const box = boxOf(building)
  const tooLarge = tooLargeFor(project, 'ce plan', scale, box)
  if (tooLarge) return { id, title, missing: [tooLarge] }
  const onFloor = groundOf(box)
  const allLines = groundOf(box)
  for (const one of [onFloor, allLines]) one.add([...furniture, ...floorShown, ...voids, ...stairs], WEIGHT.furniture)
  allLines.add(building, WEIGHT.opening)
  const dimensions = look.dimensions.show === 'none' ? [] : outsideChains(outside, building, { lines: onFloor, figures: allLines }, mm, look)
  const around = boxOf([...building, ...dimensions])
  const sheet = grown(around, NAMES * Math.max(1, look.texts))
  const ground = groundOf(sheet)
  ground.add(walls, WEIGHT.wall)
  ground.add([...floorShown, ...voids], WEIGHT.floor)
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
  if (!isPresented(project)) labels.push(...waitingNames(waiting, openings.filter(({ at }) => at === 'unknown'), onPaper, ground, look))
  const planRooms = of('room').map((room): PlanRoom => {
    const { boundary = null, area = null } = rooms.get(room.id) ?? {}
    const at = onPaper([room.at])[0]!
    return { room, boundary: boundary && seenPart(shape(boundary), covers, at), area, at }
  })
  const headroom = known(project.settings.headroom)
  const limits = headroom === undefined ? [] : placed(headroomMarks(of('room').flatMap(({ id }) => rooms.get(id)?.under?.lines ?? []), headroom, onPaper, ground, look))
  const names = placed(nameMarks(planRooms, ground, structureLines(plan, structure, box), { building: box, drawn: around, near: sheet, largest: largestOf(project, look) }, look))
  const levels = look.hides.has('levels') ? [] : floors.flatMap(({ height, polygons }) => {
    const largest = height === undefined ? undefined : levelPlace(planRooms, polygons.map(shape))
    return largest ? placed(floorLevel(height!, largest.boundary, largest.at, ground, look)) : []
  })
  const symbols = groundOf(box)
  symbols.add(furniture, WEIGHT.furniture)
  const items = look.hides.has('furniture') ? [] : of('item').flatMap((item) => areaOfItem(item) ?? []).map(shape)
  const sizes = look.dimensions.show === 'all' ? planRooms.filter(({ room }) => !isPartlyHidden(rooms.get(room.id), roofs.covers)).flatMap((room) => roomSizes(room, { all: ground, furniture: symbols, texts, items }, mm, look)) : []

  // What hangs over makes room for the heights under the slopes, which stand right beside it.
  const behind = placesOf(limits)
  const drawn = [...building.flatMap((mark) => (mark.ink === 'above' ? uncovered([mark], behind) : [mark])), ...uncovered(voids, placesOf(names)), ...furniture, ...labels, ...limits, ...names, ...levels, ...sizes, ...dimensions]
  const sections = look.hides.has('section-marks') ? [] : sectionMarks(project, mm, structure.walls.length > 0 ? outlines('cut', structure.walls.map((wall) => shape(wall.shape.outline))) : building, boxOf(drawn), look)
  const shown = [
    ...plan.elements.filter((element) => element.storey === storey.id),
    ...ways.arriving, ...ways.under.map(({ stair }) => stair), ...ways.lifts, ...roofs.shown, ...roofs.waiting.map(({ roof }) => roof), ...ways.railings, ...of('slab', neighbour(project, storey, 1)?.id ?? ''),
  ]
  const notes = notesFor(project, {
    elements: new Set(shown.map((element) => element.id)), storeys: new Set([storey.id]), levels: new Set([storey.level]),
  }, [...leftOut(plan, structure), ...roofs.waiting.map((one) => roofLeftOut(project, one))])
  const drawing = drawingOf({ id, title, scale, ...notes }, isPresented(project) ? plainMarks([...drawn, ...sections]) : [...drawn, ...sections])
  return remakable(drawing, project, 'plan', (other) => planDrawing(other, storeyId, { openingLabels }))
}

const kept = memo<Storey, ReturnType<typeof makeGeometry>>()

/** What the plane cuts and what it shows, on paper. It does not depend on the style, so choosing one is quick. */
function geometryOf(plan: PlanStorey, rooms: ReadonlyMap<Id, RoomShape>) {
  const { project: { elements, globals, levels, storeys, assemblies, settings }, storey, cut, mm } = plan
  return kept(storey, [elements, globals, levels, storeys, assemblies, settings.areaRule, settings.roomStep, cut, mm], () => makeGeometry(plan, rooms))
}

function makeGeometry(plan: PlanStorey, rooms: ReadonlyMap<Id, RoomShape>) {
  const { project, storey, of } = plan
  const boundariesOf = (use: Room['use']) => of('room').filter((room) => room.use === use).flatMap((room) => rooms.get(room.id)?.boundary ?? [])
  const structure = structureOf(plan)
  const inside = [...boundariesOf('interior'), ...boundariesOf('void')]
  const openings = openingsOf(project, structure.walls, plan.cut, { storey: storey.id, rooms: inside })
  const waiting = waitingOpenings(plan, structure)
  const [floors, ways] = [floorsOf(plan), waysOf(plan)]
  const roofs = roofsOf(plan, structure, floors.flatMap(({ polygons }) => polygons))
  const seen = (marks: readonly Mark[]) => uncovered(marks, roofs.covers.map(plan.shape))
  return {
    structure, openings, waiting, floors, ways, roofs,
    cut: structureCut(plan, structure, [...openings.filter(({ at }) => at === 'open').map(({ polygon }) => polygon), ...roofs.covers]),
    uncut: seen(uncutMarks(plan, structure)),
    floorLines: seen(floorEdges(plan, floors, boundariesOf('terrace'), [...structure.solid, ...structure.low])),
    voids: seen(voidMarks(plan, floors)),
    circulation: seen(wayMarks(plan, ways, structure.solid)),
    stairs: seen(wayMarks(plan, { ...ways, railings: [] }, structure.solid)),
    outside: outsideOf(project, structure, openings, waiting, inside),
  }
}

/** The part of a room that no roof hides, where the architect named it, or the largest one. The whole room when nothing of it is seen. */
function seenPart(boundary: Polygon, covers: readonly Polygon[], at: Spot): Polygon {
  if (covers.length === 0) return boundary
  const parts = region([boundary], covers)
  return parts.find((part) => contains(part, [...at])) ?? parts.sort((a, b) => areaOf(b) - areaOf(a))[0] ?? boundary
}

/** The sizes of a room are between its walls: they are not written where a roof hides one. */
const isPartlyHidden = (room: RoomShape | undefined, covers: readonly Polygon[]): boolean =>
  covers.length > 0 && !!room?.boundary && region([room.boundary], covers).reduce((rest, part) => rest - areaOf(part), areaOf(room.boundary)) > 1e-4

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

/** The place that the sheet, lying and then upright, leaves for a plan without the marks of the sections around it. */
function largestOf({ settings: { sheetFormat, style } }: Project, look: Look): Spot[] {
  if (!sheetFormat) return []
  return TURNS.map((turn) => {
    const [width, height] = space(sheetFormat, style?.block?.place, turn)
    return [width - 2 * reachOf(look), height - 2 * reachOf(look)]
  })
}

/** The places of some texts, with white space around them. */
const placesOf = (marks: readonly Mark[]): Polygon[] => marks.filter(({ kind }) => kind === 'text').map((mark) => {
  const { minX, minY, maxX, maxY } = grown(boxOf([mark]), AIR)
  return { outer: [[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY]], holes: [] }
})

const hasRows = (rows: readonly Row[]): rows is [Row, ...Row[]] => rows.length > 0

/** The largest room that stands on a floor, to write its level there. A terrace only when there is no room inside. */
function levelPlace(rooms: readonly PlanRoom[], floor: Polygon[]): { boundary: Polygon; at: Spot } | undefined {
  const on = rooms.filter(({ boundary, at }) => boundary && floor.some((polygon) => contains(polygon, at)))
  const isOutside = ({ room }: PlanRoom) => Number(room.use === 'terrace')
  const largest = on.sort((a, b) => isOutside(a) - isOutside(b) || (b.area ?? 0) - (a.area ?? 0))[0]
  return largest && { boundary: largest.boundary!, at: [largest.at[0], largest.at[1] - UNDER_NAME] }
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
    const { sill, height } = sizesOf(project, element)
    return sill === undefined || height === undefined ? [] : [{ id, reason: warningAbout(project, id) ?? `${named} n'a pas de place dans son mur.` }]
  })
}
