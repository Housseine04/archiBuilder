import { highestPoint } from '../core/highest'
import type { Id, Point, Project } from '../core/types'
import { find } from '../core/values'
import type { Shape } from '../shapes/types'
import { viewTowards } from './faces'
import { groundMarks, heightMarks } from './heights'
import { notesFor } from './notes'
import { ringsByLook } from './outline'
import { shownOutside } from './outside'
import { boxOf, drawingOf, line } from './paper'
import { waitingMarks } from './places'
import { isProposed } from './project'
import { remakable } from './remake'
import { bodiesOf, groundUnder, inkOf, ownerOf, screenOf, sightOf } from './sight'
import { courses, toneOf } from './tones'
import type { Drawing, Mark, NotYet, Spot } from './types'
import { placesOf, withoutVolume } from './unknown'

/** The ground is in front of every building, in metres. */
const NEAREST = -1000

/** A façade seen from outside, square to its direction, with its finishes. Furniture is left out. */
export function elevationDrawing(project: Project, elevationId: Id, shapes: ReadonlyMap<Id, Shape>): Drawing | NotYet {
  const id = `elevation:${elevationId}` as const
  const elevation = find(project.elevations, elevationId)
  const title = elevation?.name ?? 'Façade'
  const scale = project.settings.scales.elevation
  const missing = [...(elevation ? [] : ["Cette façade n'existe plus."]), ...(scale === null ? ["Choisissez l'échelle des façades."] : [])]
  if (!elevation || scale === null) return { id, title, missing }

  const mm = 1000 / scale
  const onPaper = ([u, v]: Point): Spot => [u * mm, v * mm]
  const view = viewTowards(elevation.towards)
  const bodies = bodiesOf([...shapes.values()].filter(({ type }) => type !== 'item'), view)
  // The ground hides the foundations.
  const earth = groundUnder(bodies)
  const ground = screenOf(earth.between(earth.from, earth.to), NEAREST)
  const horizon = ground.slice(0, 1).map(({ body }) => ({ body, a: [earth.from, 0, NEAREST] as const, b: [earth.to, 0, NEAREST] as const }))
  const sight = sightOf(bodies, { fronts: ground, edges: horizon })
  const { strokes, clear, shown } = sight

  const drawn = strokes.flatMap((stroke) => {
    const owner = ownerOf(stroke)
    if (!owner) return []
    const element = find(project.elements, owner.shape)
    const isUnsure = shapes.get(owner.shape)!.incomplete.length > 0 || (element && isProposed(project, element))
    const ink = isUnsure ? 'incomplete' : inkOf(stroke, owner)
    return [line(ink, [onPaper(stroke.from), onPaper(stroke.to)])]
  })
  const lacking = withoutVolume(project, shapes, shownOutside(project, elevation))
  if (drawn.length === 0) return { id, title, missing: ["Aucune partie visible n'a encore de volume.", ...notesFor(project, everything(lacking.map((one) => one.id)))] }

  const surfaces = [...ringsByLook(strokes)].filter(([look]) => look.type !== 'screen').flatMap(([look, rings]): Mark[] => {
    const finish = look.finish === null ? undefined : find(project.finishes, look.finish)
    const onSheet = rings.map((ring) => ring.map(onPaper))
    return [{ kind: 'area', ink: 'finish', rings: onSheet, colour: toneOf(look, finish) }, ...(finish?.pattern === 'brick' ? courses(onSheet, mm) : [])]
  })
  const glass = clear.map(({ from, to }) => line('far-edge', [onPaper(from), onPaper(to)]))
  const waiting = waitingMarks(shapes, lacking, placesOf(project, shapes, lacking), view, sight, mm)
  const building = [...surfaces, ...drawn, ...glass, ...waiting]
  const box = boxOf(building)
  const marks = [...building, ...groundMarks(box, null), ...heightMarks(project, box, highestPoint(project), mm)]
  const notes = notesFor(project, everything([...shown, ...lacking.map((one) => one.id)]), lacking)
  return remakable(drawingOf({ id, title, scale, notes }, marks), project, 'elevation', (other) => elevationDrawing(other, elevationId, shapes))
}

const everything = (elements: Id[]) => ({ elements: new Set(elements), storeys: new Set<Id>(), levels: null })
