import { elementNames } from '../core/french'
import { mapsFor } from '../around/relief'
import { isLeftToMaps, zeroOf } from '../core/ground'
import { memo } from '../core/memo'
import { extentOf } from '../core/sections'
import type { Path, Point, Project, SectionLine } from '../core/types'
import { find, known } from '../core/values'
import { groundFacade } from '../ground/facade'
import { readGround } from '../ground/read'
import { groundSection } from '../ground/section'
import type { Ground, GroundLine, Terrain } from '../ground/types'
import type { Polygon } from '../plan/polygon'
import { across, viewTowards, type Front, type View } from './faces'
import { partsOf } from './region'
import { crossed } from './section-plane'
import { screenOf, type Line3 } from './sight'

/** The land around the building, as the settings of the project describe it. */
export interface Land {
  terrain: Terrain
  /** Its height while it is the same everywhere, before anything is dug. */
  level: number | null
}

interface Reading {
  /** Null while nothing says how high the ground is. */
  land: Land | null
  /** In French: what is missing, and what does not go together. */
  notes: string[]
}

/** The ground of a section or a façade, in metres. */
export interface LandView {
  /** In a section the earth is cut, in a façade it is seen. */
  isCut: boolean
  earth: Polygon[]
  /** Retaining walls that are cut. */
  walls: Polygon[]
  top: GroundLine[]
  /** The land as it was before the works. */
  before: Point[][]
  /** What the earth hides of the building. */
  buried: Point[][]
  /** What the cut earth lets see behind it, at a depth. */
  ends: { screens: Front[]; edges: Line3[] }
}

/** A height alone holds around the building further than any sheet shows it. In metres. */
const AROUND = 100
/** Just behind the end of a dig, and just in front of a façade. In metres. */
const PAST = 0.01
/** Higher and lower than any drawing, in metres. */
const FAR = 1000

const kept = memo<Project['elements'], Reading>()

/** Where the architect drew the land without any height, it is the relief of the maps beside the project, as in the 3D picture. */
export function landOf(project: Project): Reading {
  const { elements, levels, storeys, assemblies, globals, settings: { ground, groundLevel, around } } = project
  const maps = isLeftToMaps(project.settings) ? mapsFor(project) : undefined
  return kept(elements, [levels, storeys, assemblies, globals, ground, groundLevel, around, maps?.relief, maps?.credit], () => readLand(project, maps))
}

function readLand(project: Project, maps: ReturnType<typeof mapsFor>): Reading {
  const { ground } = project.settings
  const level = levelGround(project)
  const sea = { zero: zeroOf(project.settings), ...(maps && { relief: maps.relief }) }
  // The height of the ground outside holds where the marks say nothing.
  const grounds = [...(ground && (ground.marks.length > 0 || !level) ? [ground] : []), ...(level ? [level] : [])]
  const readings = grounds.map((one) => readGround(project, one, sea))
  const [first] = readings
  const drawn = readings.find(({ terrain }) => terrain !== null)
  const waiting = drawn?.incomplete.flatMap((id) => find(project.elements, id) ?? []) ?? []
  return {
    land: drawn?.terrain ? { terrain: drawn.terrain, level: levelOf(drawn.terrain) } : null,
    notes: [
      ...(maps && drawn ? [`Sol tracé d'après la carte${maps.credit && ` (${maps.credit})`} : ses hauteurs ne sont pas données.`] : []),
      ...(first?.questions.map(({ text }) => text) ?? []), ...(first?.problems ?? []),
      ...(waiting.length > 0 ? [`Il y a de la terre à la place de parties incomplètes : ${elementNames(project, waiting)}.`] : []),
    ],
  }
}

function levelOf({ surface }: Terrain): number | null {
  const heights = surface.points.map(([, , z]) => z)
  const low = Math.min(...heights)
  return Math.max(...heights) - low < 1e-6 ? low : null
}

/** Level ground at the height that the project gives, with what is dug in it. */
function levelGround(project: Project): Ground | null {
  const { ground, groundLevel } = project.settings
  const outline = ground?.outline ?? squareAround(Object.values(project.elements).flatMap((element) => extentOf(project, element).points))
  if (!groundLevel || known(groundLevel) === undefined || !outline) return null
  return { ...ground, outline, digs: ground?.digs ?? [], marks: [{ id: 'level', kind: 'flat', outline, height: { above: 'zero', value: groundLevel } }] }
}

function squareAround(points: readonly Point[]): Path | null {
  if (points.length === 0) return null
  const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)]
  const [left, right, low, high] = [Math.min(...xs) - AROUND, Math.max(...xs) + AROUND, Math.min(...ys) - AROUND, Math.max(...ys) + AROUND]
  return { points: [[left, low], [right, low], [right, high], [left, high]] }
}

// ---------------------------------------------------------------- what the drawings show of it

/** The ground that a vertical plane cuts, and the ends of what is dug where the plane goes through it. */
export function landInSection({ terrain, level }: Land, section: SectionLine, view: View): LandView {
  const ends = terrain.cuts.filter(({ by }) => by === 'dig').flatMap(({ polygon: { outer, holes } }) => {
    if (crossed(section, view, { outer, holes }).length === 0) return []
    const depth = Math.max(...outer.map(depthIn(view))) + PAST
    const moved = ([x, y]: Point): Point => [x + view.ahead[0] * depth, y + view.ahead[1] * depth]
    const { earth, walls, top } = groundSection(terrain, { ...section, from: moved(section.from), to: moved(section.to) })
    const places = outer.map(across(view))
    const strip = stripOf(Math.min(...places), Math.max(...places))
    return [{ depth, parts: [...earth, ...walls], lines: top.filter(({ kind }) => kind !== 'dug').flatMap(({ points }) => partsOf(points, [strip], 'inside')) }]
  })
  const cut = groundSection(terrain, section)
  return {
    // Level land was the same line before the works: it does not need to be said.
    ...cut, isCut: true, before: level === null ? cut.before : [], buried: [],
    ends: {
      screens: ends.flatMap(({ depth, parts }) => parts.flatMap((polygon) => screenOf(polygon, depth))),
      edges: ends.flatMap(({ depth, lines }) => lines.flatMap((points) => edgesAt(points, depth - PAST / 2))),
    },
  }
}

/** The ground against a façade. Where nothing stands in it, it is the land just in front of the building, whose nearest part is at a depth. */
export function landInFacade({ terrain }: Land, towards: number, nearest: number): LandView {
  const bare = { isCut: false, walls: [], before: [], buried: [], ends: { screens: [], edges: [] } }
  const against = groundFacade(terrain, towards)
  if (against) return { ...bare, earth: [against.earth], top: against.top, buried: against.buried }
  const { right, ahead } = viewTowards(towards)
  const from: Point = [ahead[0] * (nearest - PAST), ahead[1] * (nearest - PAST)]
  const { earth, top } = groundSection(terrain, { id: '', name: '', from, to: [from[0] + right[0], from[1] + right[1]] })
  return { ...bare, earth, top }
}

/** A vertical strip of a drawing, from one place to another. */
export const stripOf = (from: number, to: number): Polygon =>
  ({ outer: [[from, -FAR], [to, -FAR], [to, FAR], [from, FAR]], holes: [] })

export const edgesAt = (points: readonly Point[], depth: number): Line3[] =>
  points.slice(1).map(([u, v], i) => [[...points[i]!, depth], [u, v, depth]])

const depthIn = ({ ahead, start }: View) => ([x, y]: Point): number => x * ahead[0] + y * ahead[1] + start
