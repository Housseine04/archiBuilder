import { memo } from '../core/memo'
import type { ElevationView, Id, Point, Project } from '../core/types'
import { find } from '../core/values'
import type { Shape } from '../shapes/types'
import { entrancesOf } from './entrances'
import { viewTowards, type Body, type Front, type Look as Surface, type View } from './faces'
import { groundMarks, heightMarks, topsOf } from './heights'
import { edgesAt, landInFacade, landOf, type Land, type LandView } from './land'
import { landMarks } from './land-marks'
import { lookOf } from './look'
import { missingFor } from './missing'
import { notesFor } from './notes'
import { ringsByLook } from './outline'
import { shownOutside } from './outside'
import { boxOf, drawingOf } from './paper'
import { peopleMarks } from './people'
import { waitingLines } from './places'
import { isPresented, signsOf } from './presentation'
import { remakable } from './remake'
import { seenMarks, seenOf, type Seen } from './seen'
import { bodiesOf, groundUnder, screenOf, sightOf } from './sight'
import { courses, toneOf } from './tones'
import { tooLargeFor } from './too-large'
import type { Drawing, Mark, NotYet, Spot } from './types'
import { placesOf, withoutVolume, type LeftOut } from './unknown'
import { absentWalls, nameMarks, waitingNames, type WaitingName } from './waiting-signs'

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
  const { land, notes: aboutLand } = landOf(project)
  const { view, seen, names, surfaces, land: around, screens } = geometryOf(project, elevation, shapes, lacking, land)
  if (seen.lines.length === 0) return { id, title, missing: ["Aucune partie visible n'a encore de volume.", ...notesFor(project, everything(lacking.map((one) => one.id))).notes] }

  const tones = look.hides.has('finishes') ? [] : surfaces.flatMap(({ look: own, rings }): Mark[] => {
    const finish = own.finish === null ? undefined : find(project.finishes, own.finish)
    const onSheet = rings.map((ring) => ring.map(onPaper))
    return [{ kind: 'area', ink: 'finish', rings: onSheet, colour: toneOf(own, finish) }, ...(finish?.pattern === 'brick' ? courses(onSheet, mm) : [])]
  })
  const lines = seenMarks(isPresented(project) ? { ...seen, waiting: [] } : seen, signsOf(project, shapes), mm)
  const building = [...tones, ...lines]
  const box = boxOf(building)
  const tooLarge = tooLargeFor(project, 'cette façade', scale, box)
  if (tooLarge) return { id, title, missing: [tooLarge] }
  const waiting = isPresented(project) ? [] : [...nameMarks(names, mm, look), ...absentWalls(project, lacking, shapes, view, box, mm, look)]
  const isOutside = shownOutside(project, elevation)
  const doors = [...seen.shown].filter((id) => {
    const element = find(project.elements, id)
    const wall = element?.type === 'opening' ? find(project.elements, element.wall) : undefined
    return wall && isOutside(wall)
  })
  const tops = topsOf(project, seen.shown, building, mm)
  const ground = land && around
    ? landMarks(project, land, around, building, tops, entrancesOf(project, land.terrain, doors, viewTowards(elevation.towards)).filter(({ isFaced }) => isFaced), mm, look)
    : { under: [], over: [...groundMarks(box, null, look), ...heightMarks(project, box, tops, mm, look)] }
  const people = look.hides.has('people') ? [] : peopleMarks(project, shapes, elevation, { view, screens, from: NEAREST }, mm)
  const marks = [...tones, ...people, ...lines, ...waiting, ...ground.under, ...ground.over]
  const notes = notesFor(project, everything([...seen.shown, ...lacking.map((one) => one.id)]), lacking, aboutLand)
  return remakable(drawingOf({ id, title, scale, ...notes }, marks), project, 'elevation', (other) => elevationDrawing(other, elevationId, shapes))
}

interface Geometry {
  view: View
  names: WaitingName[]
  seen: Seen
  surfaces: { look: Surface; rings: Point[][] }[]
  land: LandView | null
  /** The ground, which hides the foundations. */
  screens: readonly Front[]
}

const kept = memo<ElevationView, Geometry>()

/** What is seen of the building, in metres. Neither the style nor the scale changes it. */
function geometryOf(project: Project, elevation: ElevationView, shapes: ReadonlyMap<Id, Shape>, lacking: readonly LeftOut[], land: Land | null): Geometry {
  const { elements, globals, levels, storeys, assemblies } = project
  return kept(elevation, [land, elements, globals, levels, storeys, assemblies, ...shapes.values()], () => makeGeometry(project, elevation, shapes, lacking, land))
}

function makeGeometry(project: Project, { towards }: ElevationView, shapes: ReadonlyMap<Id, Shape>, lacking: readonly LeftOut[], land: Land | null): Geometry {
  const view = viewTowards(towards)
  const bodies = bodiesOf([...shapes.values()].filter(({ type }) => type !== 'item'), view)
  const around = land && landInFacade(land, towards, nearestOf(bodies))
  const level = groundUnder(bodies)
  const screens = (around?.earth ?? [level.between(level.from, level.to)]).flatMap((polygon) => screenOf(polygon, NEAREST))
  const sight = sightOf(bodies, {
    fronts: screens,
    edges: around ? around.top.flatMap(({ points }) => edgesAt(points, NEAREST)) : edgesAt([[level.from, 0], [level.to, 0]], NEAREST),
  })
  const places = placesOf(project, shapes, lacking)
  return {
    view, screens, land: around,
    names: waitingNames(project, lacking, places, view, sight),
    seen: seenOf(sight, waitingLines(shapes, lacking, places, view, sight)),
    surfaces: [...ringsByLook(sight.strokes)].filter(([look]) => look.type !== 'screen').map(([look, rings]) => ({ look, rings })),
  }
}

function nearestOf(bodies: readonly Body[]): number {
  let nearest = Infinity
  for (const { points } of bodies) for (let i = 2; i < points.length; i += 3) nearest = Math.min(nearest, points[i]!)
  return nearest
}

const everything = (elements: Id[]) => ({ elements: new Set(elements), storeys: new Set<Id>(), levels: null })
