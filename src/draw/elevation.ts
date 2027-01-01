import { highestPoint } from '../core/highest'
import { memo } from '../core/memo'
import type { ElevationView, Id, Point, Project } from '../core/types'
import { find } from '../core/values'
import type { Polygon } from '../plan'
import type { Shape } from '../shapes/types'
import { viewTowards, type Look as Surface } from './faces'
import { groundMarks, heightMarks } from './heights'
import { lookOf } from './look'
import { missingFor } from './missing'
import { notesFor } from './notes'
import { ringsByLook } from './outline'
import { shownOutside } from './outside'
import { boxOf, drawingOf } from './paper'
import { peopleMarks } from './people'
import { waitingLines } from './places'
import { isProposed } from './project'
import { remakable } from './remake'
import { seenMarks, seenOf, type Seen } from './seen'
import { bodiesOf, groundUnder, screenOf, sightOf } from './sight'
import { courses, toneOf } from './tones'
import type { Drawing, Mark, NotYet, Spot } from './types'
import { placesOf, withoutVolume, type LeftOut } from './unknown'

/** The ground is in front of every building, in metres. */
const NEAREST = -1000

/** A façade seen from outside, square to its direction, with its finishes. Furniture is left out. */
export function elevationDrawing(project: Project, elevationId: Id, shapes: ReadonlyMap<Id, Shape>): Drawing | NotYet {
  const id = `elevation:${elevationId}` as const
  const elevation = find(project.elevations, elevationId)
  const title = elevation?.name ?? 'Façade'
  const scale = project.settings.scales.elevation
  const missing = [...(elevation ? [] : ["Cette façade n'existe plus."]), ...missingFor('elevation', project.settings)]
  if (!elevation || scale === null) return { id, title, missing }

  const mm = 1000 / scale
  const onPaper = ([u, v]: Point): Spot => [u * mm, v * mm]
  const look = lookOf(project.settings.style)
  const lacking = withoutVolume(project, shapes, shownOutside(project, elevation))
  const { seen, surfaces, earth } = geometryOf(project, elevation, shapes, lacking)
  const isWaiting = (id: Id) => {
    const element = find(project.elements, id)
    return shapes.get(id)!.incomplete.length > 0 || (element !== undefined && isProposed(project, element))
  }
  if (seen.lines.length === 0) return { id, title, missing: ["Aucune partie visible n'a encore de volume.", ...notesFor(project, everything(lacking.map((one) => one.id)))] }

  const tones = look.hides.has('finishes') ? [] : surfaces.flatMap(({ look: own, rings }): Mark[] => {
    const finish = own.finish === null ? undefined : find(project.finishes, own.finish)
    const onSheet = rings.map((ring) => ring.map(onPaper))
    return [{ kind: 'area', ink: 'finish', rings: onSheet, colour: toneOf(own, finish) }, ...(finish?.pattern === 'brick' ? courses(onSheet, mm) : [])]
  })
  const lines = seenMarks(seen, isWaiting, mm)
  const box = boxOf([...tones, ...lines])
  const people = look.hides.has('people') ? [] : peopleMarks(project, shapes, elevation, { view: viewTowards(elevation.towards), screens: earth, from: NEAREST }, mm)
  const marks = [...tones, ...people, ...lines, ...groundMarks(box, null, look), ...heightMarks(project, box, highestPoint(project), mm, look)]
  const notes = notesFor(project, everything([...seen.shown, ...lacking.map((one) => one.id)]), lacking)
  return remakable(drawingOf({ id, title, scale, notes }, marks), project, 'elevation', (other) => elevationDrawing(other, elevationId, shapes))
}

interface Geometry {
  seen: Seen
  surfaces: { look: Surface; rings: Point[][] }[]
  /** The ground, which hides the foundations. */
  earth: Polygon[]
}

const kept = memo<ElevationView, Geometry>()

/** What is seen of the building, in metres. Neither the style nor the scale changes it. */
function geometryOf(project: Project, elevation: ElevationView, shapes: ReadonlyMap<Id, Shape>, lacking: readonly LeftOut[]): Geometry {
  const { elements, globals, levels, storeys, assemblies } = project
  return kept(elevation, [elements, globals, levels, storeys, assemblies, ...shapes.values()], () => makeGeometry(project, elevation, shapes, lacking))
}

function makeGeometry(project: Project, { towards }: ElevationView, shapes: ReadonlyMap<Id, Shape>, lacking: readonly LeftOut[]): Geometry {
  const view = viewTowards(towards)
  const bodies = bodiesOf([...shapes.values()].filter(({ type }) => type !== 'item'), view)
  const level = groundUnder(bodies)
  const earth = [level.between(level.from, level.to)]
  const ground = earth.flatMap((polygon) => screenOf(polygon, NEAREST))
  const horizon = ground.slice(0, 1).map(({ body }) => ({ body, a: [level.from, 0, NEAREST] as const, b: [level.to, 0, NEAREST] as const }))
  const sight = sightOf(bodies, { fronts: ground, edges: horizon })
  return {
    seen: seenOf(sight, waitingLines(shapes, lacking, placesOf(project, shapes, lacking), view, sight)),
    earth,
    surfaces: [...ringsByLook(sight.strokes)].filter(([look]) => look.type !== 'screen').map(([look, rings]) => ({ look, rings })),
  }
}

const everything = (elements: Id[]) => ({ elements: new Set(elements), storeys: new Set<Id>(), levels: null })
