import { memo } from '../core/memo'
import { extentOf, isInSection } from '../core/sections'
import type { Id, Point, Project, SectionLine } from '../core/types'
import { byId, find, heightOf } from '../core/values'
import { projectRooms, type Polygon } from '../plan'
import type { Shape } from '../shapes/types'
import { cutMarks, cutShape, FILL, outlines, type CutPart, type CutShape } from './cut-marks'
import { crossSection } from './cross-section'
import { entrancesOf } from './entrances'
import type { Body, Front, Look as Surface, View } from './faces'
import { groundMarks, heightMarks, topsOf } from './heights'
import { settingsOf, settle } from './label'
import { landInSection, landOf, type Land, type LandView } from './land'
import { landMarks } from './land-marks'
import { lookOf, type Look } from './look'
import { missingFor } from './missing'
import { notesFor } from './notes'
import { boxOf, drawingOf, grown, line, type Box } from './paper'
import { peopleMarks } from './people'
import { groundOf, WEIGHT } from './place'
import { waitingLines } from './places'
import { isPresented, plainMarks, signsOf } from './presentation'
import { partsOf, region, ringsOf } from './region'
import { remakable } from './remake'
import { cavities, crossed, cutPlaces, viewOf } from './section-plane'
import { seenMarks, seenOf, type Seen } from './seen'
import { bodiesOf, groundUnder, screenOf, sightOf } from './sight'
import { tooLargeFor } from './too-large'
import type { Drawing, Mark, NotYet, Spot } from './types'
import { placesOf, withoutVolume, type LeftOut, type Place } from './unknown'
import { absentWalls, nameMarks, waitingNames, type WaitingName } from './waiting-signs'
import { wholeItems } from './whole-items'

/** Material this close to the ground, above or below, stops it. In metres. */
const AT_GROUND = 0.05
/** A line of the ground this close to the edge of material runs along it. In metres. */
const AT_EDGE = 0.005
/** Further than any building, in metres. */
const FAR = 1000
/** What a name covers of what is seen behind the plane counts a little more than furniture on a plan. */
const SEEN_BEHIND = 3
/** More white space around a name than on a plan, on paper in millimetres: the lines behind it are longer. */
const AROUND_NAME = 1.5

/** What a vertical plane cuts, and everything that is seen behind it. */
export function sectionDrawing(project: Project, sectionId: Id, shapes: ReadonlyMap<Id, Shape>): Drawing | NotYet {
  const id = `section:${sectionId}` as const
  const section = find(project.sections, sectionId)
  const title = section?.name ?? 'Coupe'
  const scale = project.settings.scales.section
  const missing = [...(section ? [] : ["Cette coupe n'existe plus."]), ...missingFor('section', project.settings)]
  if (!section || scale === null) return { id, title, missing }

  const mm = 1000 / scale
  const look = lookOf(project.settings.style)
  const onPaper = ([u, v]: Point): Spot => [u * mm, v * mm]
  const shape = ({ outer, holes }: Polygon): Polygon => ({ outer: outer.map(onPaper) as Point[], holes: holes.map((hole) => hole.map(onPaper) as Point[]) })
  const lacking = withoutVolume(project, shapes, (holder) => isInSection(extentOf(project, holder), section))
  const places = placesOf(project, shapes, lacking)
  const { land, notes: aboutLand } = landOf(project)
  const geometry = geometryOf(project, section, shapes, { lacking, places, land, hasFurniture: !look.hides.has('furniture') })
  const { view, cut, gaps, solid, ground, screens, seen } = geometry
  const isWhole = look.cut.look !== 'layers'
  const [signOf, isShown] = [signsOf(project, shapes), isPresented(project)]
  const beyond = seenMarks(isShown ? { ...seen, waiting: [] } : seen, signOf, mm)
  const concerned = { elements: new Set([...seen.shown, ...cut.map((piece) => piece.shape), ...lacking.map((one) => one.id)]), storeys: new Set<Id>(), levels: null }
  const notes = notesFor(project, concerned, lacking, aboutLand)
  if (beyond.length === 0 && cut.length === 0) return { id, title, missing: ["Aucune partie visible n'a encore de volume.", ...notes.notes] }

  const layers = cutMarks(keptCut(geometry, [mm, isWhole], () => cutShape([...cut.filter(isMaterial), ...(isWhole ? gaps : [])], shape, { isSection: true })), look.cut)
  const material = [
    ...(isShown ? plainMarks(layers) : layers),
    ...cut.filter((piece) => !isMaterial(piece)).flatMap((piece) => thinMarks(piece, shape(piece.polygon))),
    ...(['proposed', 'incomplete'] as const).flatMap((sign) => outlines(sign, cut.filter((piece) => signOf(piece.shape) === sign).map(({ polygon }) => shape(polygon)))),
    ...(isShown ? [] : cutPlaces(places, section, view, mm)),
  ]
  const box = boxOf([...material, ...beyond])
  const tooLarge = tooLargeFor(project, 'cette coupe', scale, box)
  if (tooLarge) return { id, title, missing: [tooLarge] }
  const waiting = isShown ? [] : [...nameMarks(geometry.names, mm, look, true), ...absentWalls(project, lacking, shapes, view, box, mm, look)]
  const names = look.hides.has('room-names') ? [] : roomNames(project, section, view, solid.map(shape), beyond, waiting, box, mm, look)
  const tops = topsOf(project, concerned.elements, [...beyond, ...material], mm)
  const around = land && geometry.land
    ? landMarks(project, land, geometry.land, [...beyond, ...material], tops, entrancesOf(project, land.terrain, new Set(cut.map((piece) => piece.shape)), view), mm, look)
    : { under: [], walls: [], strip: null, over: [...groundMarks(box, ground && [ground[0] * mm, ground[1] * mm], look), ...heightMarks(project, box, tops, mm, look)] }
  const behind = around.strip ? geometry.behind.flatMap((points) => partsOf(points, [around.strip], 'inside')) : []
  const people = look.hides.has('people') ? [] : peopleMarks(project, shapes, section, { view, screens, from: 0 }, mm)
  const marks = [
    ...people, ...around.under, ...behind.map((points) => line('edge', points.map(onPaper))), ...beyond,
    ...(around.walls.length > 0 ? cutMarks(cutShape(around.walls.map((polygon) => ({ polygon, role: 'structure', look: '' })), shape), look.cut) : []),
    ...material, ...waiting, ...names, ...around.over,
  ]
  return remakable(drawingOf({ id, title, scale, ...notes }, marks), project, 'section', (other) => sectionDrawing(other, sectionId, shapes))
}

/** What the plane cuts out of one volume. Joinery, railings and lifts have no role: they are drawn with thin lines. */
interface CutPiece {
  polygon: Polygon
  shape: Id
  role: CutPart['role'] | null
  kind: Surface['role']
  isLift: boolean
  look: string
}

const isMaterial = (piece: CutPiece): piece is CutPiece & CutPart => piece.role !== null

interface Geometry {
  view: View
  cut: CutPiece[]
  /** The air in the walls: a part of the wall when it is drawn in one tone. */
  gaps: CutPart[]
  solid: Polygon[]
  /** Where the ground stops at level 0,00, while the project does not describe the land. */
  ground: readonly [from: number, to: number] | null
  land: LandView | null
  /** What is cut and the earth, which hide what is behind them. */
  screens: readonly Front[]
  /** The edges of what is dug, behind the plane. */
  behind: [Point, Point][]
  seen: Seen
  names: WaitingName[]
}

const kept = memo<SectionLine, Geometry>()
const keptCut = memo<Geometry, CutShape>()

interface Wanted {
  lacking: readonly LeftOut[]
  places: ReadonlyMap<Id, Place>
  land: Land | null
  hasFurniture: boolean
}

/** What the plane cuts and what is seen behind it, in metres. Neither the scale nor the rest of the style changes it. */
function geometryOf(project: Project, section: SectionLine, shapes: ReadonlyMap<Id, Shape>, wanted: Wanted): Geometry {
  const { elements, globals, levels, storeys, assemblies } = project
  return kept(section, [wanted.hasFurniture, wanted.land, elements, globals, levels, storeys, assemblies, ...shapes.values()], () => makeGeometry(project, section, shapes, wanted))
}

function makeGeometry(project: Project, section: SectionLine, shapes: ReadonlyMap<Id, Shape>, { lacking, places, land, hasFurniture }: Wanted): Geometry {
  const view = viewOf(section)
  const bodies = wholeItems(bodiesOf([...shapes.values()].filter(({ type, isPerson }) => type !== 'item' || (hasFurniture && !isPerson)), view))
  const cut = bodies.flatMap((body) => crossSection(body).map((polygon): CutPiece => {
    const { shape, look: { key, role, type }, inside = key } = body
    return { polygon, shape, role: roleOf(body), kind: role, isLift: type === 'lift', look: inside }
  }))
  const solid = region(cut.filter(isMaterial).map(({ polygon }) => polygon))
  const ground = groundIn(solid)
  const gaps = cavities(project, section, view)
  const around = land && withoutCut(landInSection(land, section, view), solid)
  const earth = around ? [...around.earth, ...around.walls] : earthOf(project, ground, bodies)
  const screens = [...[...cut.map(({ polygon }) => polygon), ...gaps, ...earth].flatMap((polygon) => screenOf(polygon, 0)), ...(around?.ends.screens ?? [])]
  const sight = sightOf(bodies, { fronts: screens, edges: [] }, 0)
  return {
    view, cut, gaps: gaps.map((polygon) => ({ polygon, role: 'cavity', look: '' })), solid, ground, screens, land: around,
    behind: around?.ends.edges.flatMap(([a, b]) => sight.visible(a, b)) ?? [],
    seen: seenOf(sight, waitingLines(shapes, lacking, places, view, sight)),
    names: waitingNames(project, lacking, places, view, sight),
  }
}

/** The line of the ground stops at what stands in it: a stair that starts below it is cut like a wall. */
const withoutCut = (land: LandView, solid: readonly Polygon[]): LandView =>
  ({ ...land, top: land.top.flatMap(({ kind, points }) => partsOf(points, solid, 'outside', AT_EDGE).map((part) => ({ kind, points: part }))) })

function roleOf({ look: { role, type }, layer }: Body): CutPart['role'] | null {
  if (type === 'lift') return null
  return role === 'layer' || role === 'step' ? (layer ?? 'structure') : role === 'body' ? 'structure' : null
}

function thinMarks({ kind, isLift }: CutPiece, polygon: Polygon): Mark[] {
  const rings = ringsOf(polygon) as Spot[][]
  if (isLift) {
    const [a, b, c, d] = corners(polygon)
    return [...rings.map((ring) => line('edge', ring, true)), line('far-edge', [a, c]), line('far-edge', [b, d])]
  }
  return [...(kind === 'glass' ? [] : [{ kind: 'area', ink: 'opening', rings } satisfies Mark]), ...rings.map((ring) => line('opening', ring, true))]
}

function corners({ outer }: Polygon): [Spot, Spot, Spot, Spot] {
  const [us, vs] = [outer.map(([u]) => u), outer.map(([, v]) => v)]
  const [left, right, low, high] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)]
  return [[left, low], [right, low], [right, high], [left, high]]
}

/** From the first to the last material that the ground meets, across the drawing. Wider foundations below it do not count. */
export function groundIn(solid: readonly Polygon[]): [from: number, to: number] | null {
  const parts = [-AT_GROUND, 0, AT_GROUND].flatMap((v) => partsOf([[-FAR, v], [FAR, v]], solid, 'inside')).flat().map(([u]) => u)
  return parts.length > 0 ? [Math.min(...parts), Math.max(...parts)] : null
}

/** The ground behind the plane: everything below level 0,00, except between the outer walls of a basement. */
function earthOf(project: Project, ground: readonly [from: number, to: number] | null, bodies: readonly Body[]): Polygon[] {
  const { from, to, between } = groundUnder(bodies)
  const hasBasement = Object.values(project.storeys).some(({ level }) => (heightOf(project, { level }) ?? 0) < 0)
  return hasBasement && ground ? [between(from, ground[0]), between(ground[1], to)] : [between(from, to)]
}

/** The names of the rooms that the plane goes through, where they cover the least. */
function roomNames(project: Project, section: SectionLine, view: View, solid: Polygon[], beyond: readonly Mark[], waiting: readonly Mark[], box: Box, mm: number, { font, size }: Look): Mark[] {
  const ground = groundOf(box)
  ground.add(outlines('cut', solid), WEIGHT.wall)
  ground.add(beyond, SEEN_BEHIND)
  ground.add(waiting, WEIGHT.text)
  const rooms = projectRooms(project)
  return Object.values(project.elements).sort(byId).flatMap((element): Mark[] => {
    const boundary = element.type === 'room' ? rooms.get(element.id)?.boundary : undefined
    const floor = heightOf(project, { level: find(project.storeys, element.storey)?.level ?? '' })
    if (!boundary || floor === undefined || !element.name) return []
    const [longest] = crossed(section, view, boundary).sort((a, b) => b[1] - b[0] - (a[1] - a[0]))
    if (!longest) return []
    const [left, right] = [longest[0] * mm, longest[1] * mm]
    const within = { minX: left + 1, maxX: right - 1, minY: (floor + 0.3) * mm, maxY: (floor + 2.6) * mm }
    const name = settle(settingsOf([{ text: element.name, size: size.room, strong: true, ink: 'text', font }]), [(left + right) / 2, (floor + 1.5) * mm], within, 1, (box) => ground.under(grown(box, AROUND_NAME)))
    if (!name) return []
    ground.add(name.marks, WEIGHT.text)
    return [...clearing(name.box, solid), ...name.marks]
  })
}

/** The lines behind a name stop around it, and what is cut never does. */
const clearing = ({ minX, minY, maxX, maxY }: Box, solid: readonly Polygon[]): Mark[] =>
  region([{ outer: [[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY]], holes: [] }], solid)
    .map((part) => ({ kind: 'area', ink: 'opening', rings: ringsOf(part) as Spot[][], colour: FILL.light }))
