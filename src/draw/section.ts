import { highestPoint } from '../core/highest'
import { extentOf, isInSection } from '../core/sections'
import type { Id, Point, Project, SectionLine } from '../core/types'
import { byId, find, heightOf } from '../core/values'
import { projectRooms, type Polygon } from '../plan'
import type { Shape } from '../shapes/types'
import { cutMarks, outlines, type CutPart } from './cut-marks'
import { crossSection } from './cross-section'
import type { Body, View } from './faces'
import { groundMarks, heightMarks } from './heights'
import { settingsOf, settle } from './label'
import { notesFor } from './notes'
import { boxOf, drawingOf, line, type Box } from './paper'
import { TEXT } from './pens'
import { groundOf, WEIGHT } from './place'
import { waitingMarks } from './places'
import { isProposed } from './project'
import { partsOf, region, ringsOf } from './region'
import { remakable } from './remake'
import { cavities, crossed, cutPlaces, viewOf } from './section-plane'
import { bodiesOf, groundUnder, inkOf, ownerOf, screenOf, sightOf } from './sight'
import type { Drawing, Mark, NotYet, Spot } from './types'
import { placesOf, withoutVolume } from './unknown'

/** Material this close to the ground, above or below, stops it. In metres. */
const AT_GROUND = 0.05
/** Further than any building, in metres. */
const FAR = 1000
/** What a name covers of what is seen behind the plane counts a little more than furniture on a plan. */
const SEEN_BEHIND = 3

/** What a vertical plane cuts, and everything that is seen behind it. */
export function sectionDrawing(project: Project, sectionId: Id, shapes: ReadonlyMap<Id, Shape>): Drawing | NotYet {
  const id = `section:${sectionId}` as const
  const section = find(project.sections, sectionId)
  const title = section?.name ?? 'Coupe'
  const scale = project.settings.scales.section
  const missing = [...(section ? [] : ["Cette coupe n'existe plus."]), ...(scale === null ? ["Choisissez l'échelle des coupes."] : [])]
  if (!section || scale === null) return { id, title, missing }

  const mm = 1000 / scale
  const onPaper = ([u, v]: Point): Spot => [u * mm, v * mm]
  const shape = ({ outer, holes }: Polygon): Polygon => ({ outer: outer.map(onPaper) as Point[], holes: holes.map((hole) => hole.map(onPaper) as Point[]) })
  const view = viewOf(section)
  const bodies = bodiesOf(shapes.values(), view)
  const cut = bodies.flatMap((body) => crossSection(body).map((polygon) => ({ body, polygon })))
  const parts = cut.flatMap(({ body, polygon }): CutPart[] => {
    const role = roleOf(body)
    return role ? [{ polygon, role, look: body.look.key }] : []
  })
  const solid = region(parts.map(({ polygon }) => polygon))

  const ground = groundIn(solid)
  const screens = [...cut.map(({ polygon }) => polygon), ...cavities(project, section, view), ...earthOf(project, ground, bodies)].flatMap((polygon) => screenOf(polygon, 0))
  const sight = sightOf(bodies, { fronts: screens, edges: [] }, 0)
  const { strokes, clear, shown } = sight
  const lacking = withoutVolume(project, shapes, (holder) => isInSection(extentOf(project, holder), section))
  const places = placesOf(project, shapes, lacking)
  const isWaiting = (id: Id) => {
    const element = find(project.elements, id)
    return shapes.get(id)!.incomplete.length > 0 || (element !== undefined && isProposed(project, element))
  }
  const beyond = [
    ...strokes.flatMap((stroke) => {
      const owner = ownerOf(stroke)
      return owner ? [line(isWaiting(owner.shape) ? 'incomplete' : inkOf(stroke, owner), [onPaper(stroke.from), onPaper(stroke.to)])] : []
    }),
    ...clear.map(({ from, to }) => line('far-edge', [onPaper(from), onPaper(to)])),
    ...waitingMarks(shapes, lacking, places, view, sight, mm),
  ]
  const concerned = { elements: new Set([...shown, ...cut.map(({ body }) => body.shape), ...lacking.map((one) => one.id)]), storeys: new Set<Id>(), levels: null }
  const notes = notesFor(project, concerned, lacking)
  if (beyond.length === 0 && cut.length === 0) return { id, title, missing: ["Aucune partie visible n'a encore de volume.", ...notes] }

  const material = [
    ...cutMarks(parts, shape),
    ...cut.filter(({ body }) => roleOf(body) === null).flatMap(({ body, polygon }) => thinMarks(body, shape(polygon))),
    ...outlines('incomplete', cut.filter(({ body }) => isWaiting(body.shape)).map(({ polygon }) => shape(polygon))),
    ...cutPlaces(places, section, view, mm),
  ]
  const box = boxOf([...material, ...beyond])
  const marks = [
    ...beyond, ...material,
    ...roomNames(project, section, view, solid.map(shape), beyond, box, mm),
    ...groundMarks(box, ground && [ground[0] * mm, ground[1] * mm]),
    ...heightMarks(project, box, highestPoint(project), mm),
  ]
  return remakable(drawingOf({ id, title, scale, notes }, marks), project, 'section', (other) => sectionDrawing(other, sectionId, shapes))
}

/** The material of what is cut. Null for joinery, railings, furniture and lifts, which are drawn with thin lines. */
function roleOf({ look: { role, type }, layer }: Body): CutPart['role'] | null {
  if (type === 'lift') return null
  return role === 'layer' ? (layer ?? 'structure') : role === 'body' || role === 'step' ? 'structure' : null
}

function thinMarks({ look: { role, type } }: Body, polygon: Polygon): Mark[] {
  const rings = ringsOf(polygon) as Spot[][]
  if (type === 'lift') {
    const [a, b, c, d] = corners(polygon)
    return [...rings.map((ring) => line('edge', ring, true)), line('far-edge', [a, c]), line('far-edge', [b, d])]
  }
  const ink = role === 'furniture' ? 'furniture' : 'opening'
  return [...(role === 'glass' ? [] : [{ kind: 'area', ink: 'opening', rings } satisfies Mark]), ...rings.map((ring) => line(ink, ring, true))]
}

function corners({ outer }: Polygon): [Spot, Spot, Spot, Spot] {
  const [us, vs] = [outer.map(([u]) => u), outer.map(([, v]) => v)]
  const [left, right, low, high] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)]
  return [[left, low], [right, low], [right, high], [left, high]]
}

/** From the first to the last material that the ground meets, across the drawing. Wider foundations below it do not count. */
function groundIn(solid: readonly Polygon[]): [from: number, to: number] | null {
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
function roomNames(project: Project, section: SectionLine, view: View, solid: Polygon[], beyond: readonly Mark[], box: Box, mm: number): Mark[] {
  const ground = groundOf(box)
  ground.add(outlines('cut', solid), WEIGHT.wall)
  ground.add(beyond, SEEN_BEHIND)
  const rooms = projectRooms(project)
  return Object.values(project.elements).sort(byId).flatMap((element): Mark[] => {
    const boundary = element.type === 'room' ? rooms.get(element.id)?.boundary : undefined
    const floor = heightOf(project, { level: find(project.storeys, element.storey)?.level ?? '' })
    if (!boundary || floor === undefined || !element.name) return []
    const [longest] = crossed(section, view, boundary).sort((a, b) => b[1] - b[0] - (a[1] - a[0]))
    if (!longest) return []
    const [left, right] = [longest[0] * mm, longest[1] * mm]
    const within = { minX: left + 1, maxX: right - 1, minY: (floor + 0.3) * mm, maxY: (floor + 2.6) * mm }
    const name = settle(settingsOf([{ text: element.name, size: TEXT.room, strong: true, ink: 'text' }]), [(left + right) / 2, (floor + 1.5) * mm], within, 1, ground.under)
    const marks = name?.marks ?? []
    ground.add(marks, WEIGHT.text)
    return marks
  })
}
