import { metres } from '../core/french'
import type { Point } from '../core/types'
import { landInFacade, stripOf } from '../draw/land'
import { partsOf } from '../draw/region'
import type { Spot } from '../draw/types'
import { boxOf } from './angle'
import { fromAfar, type Eye, type Place } from './eye'
import { person } from './figures'
import { write } from './lettering'
import { createPad, type Pad } from './pad'
import { panesOf } from './panes'
import { placeOf, targetsOf } from './places'
import { railsOf } from './rails'
import { drawView } from './render'
import { sceneOf, type View } from './scene'
import { FIELD, HEAD, scaleFor, type Fact, type Sketch } from './sketch'
import { entrancesOf, type Subject } from './subject'
import { compassName, DAYS, duration } from './sunlight'
import type { Target } from './types'

/** The façades stand in a table, in millimetres. Each has its name and what is said of it below. */
const TABLE = { left: 14, right: 304, bottom: 6, top: FIELD.height - HEAD - 14, air: 16, name: 20 }
const MOST = 4
/** How far the ground goes on beside the building, in millimetres. */
const OVER = 7
/** A place that is further than this from everything that is seen is on no façade, in metres. */
const NEAR = 3

interface Face {
  id: string
  name: string
  /** The direction of sight, in degrees from +x. */
  towards: number
}

/** The sides of the building at one scale, in the light of drawings: from the left, from above and from behind the viewer. */
export function facadesSketch(subject: Subject): Sketch {
  const { hand, outer, sides, sun, top, choices, land } = subject
  const pad = createPad(hand)
  const faces = facesOf(subject)
  if (faces.length === 0) return { pad, facts: [], targets: [], spotOf: () => null, missing: ['Façades non dessinées : aucun mur extérieur complet.'] }

  const scene = sceneOf(outer)
  const box = boxOf(outer)
  const frames = faces.map(({ towards }) => {
    const eye = fromAfar(towards)
    const corners = [[box.minX, box.minY], [box.maxX, box.minY], [box.maxX, box.maxY], [box.minX, box.maxY]].map(([x, y]) => eye.see([x!, y!, 0])!)
    const [from, to] = [Math.min(...corners.map(([u]) => u)), Math.max(...corners.map(([u]) => u))]
    return { eye, from, to, groundLine: groundAgainst(subject, towards, Math.min(...corners.map(([, , depth]) => depth))) }
  })
  const drop = Math.max(0, ...frames.flatMap(({ from, to, groundLine }) => groundLine(from, to).map(([, v]) => -v)))
  const columns = faces.length > 1 ? 2 : 1
  const rows = Math.ceil(faces.length / columns)
  const widths = Array.from({ length: columns }, (_, i) => Math.max(...frames.filter((_, k) => k % columns === i).map(({ from, to }) => to - from)))
  const width = widths.reduce((total, one) => total + one, 0)
  const scale = scaleFor([width, (box.high + drop) * rows], [TABLE.right - TABLE.left - (columns - 1) * TABLE.air, TABLE.top - TABLE.bottom - rows * TABLE.name - (rows - 1) * TABLE.air * 0.5])
  const spare = (TABLE.right - TABLE.left - (columns - 1) * TABLE.air - width * scale) / (columns + 1)
  const high = (TABLE.top - TABLE.bottom) / rows

  const facts: Fact[] = []
  const targets: (Target & { at: Place })[] = []
  faces.forEach(({ id, name, towards }, i) => {
    const { eye, from, to, groundLine } = frames[i]!
    const column = i % columns
    const left = TABLE.left + spare * (column + 1) + widths.slice(0, column).reduce((total, one) => total + one * scale + TABLE.air, 0)
    const base = TABLE.top - (Math.floor(i / columns) + 1) * high + TABLE.name
    const foot = base + drop * scale
    const start = left + ((widths[column]! - (to - from)) * scale) / 2
    const onPaper = ([u, v]: Point): Spot => [start + (u - from) * scale, foot + v * scale]
    pad.from(onPaper([0, 0]))
    const view = drawFace(pad, subject, scene, eye, onPaper)
    const line = groundLine(from - OVER / scale, to + OVER / scale)
    const ground = line.map(onPaper)
    const [west, east] = [ground[0]![0], ground.at(-1)![0]]
    // What is below the ground is not a part of a façade.
    const deep = foot - Math.max(TABLE.name, TABLE.name * 0.25 - box.low * scale)
    pad.paper([[...ground, [east, deep], [west, deep]]])
    if (ground.length === 2) pad.line(ground[0]!, ground[1]!, 'cut')
    else pad.path(ground, 'cut')
    write(pad, [name], [start, base - 8], { size: 4, wide: 1.2 })

    const out: Point = [-eye.ahead[0], -eye.ahead[1]]
    const own = sides.filter((side) => faces.every((face) => facing(side.out, towards) >= facing(side.out, face.towards) - 1e-9))
    const [walls, glass] = [own.reduce((total, side) => total + side.area, 0), own.reduce((total, side) => total + side.glazed, 0)]
    if (sun) facts.push({ id: `sun.${id}`, text: `Soleil : ${(['winter', 'summer'] as const).map((day) => `${duration(sun.hoursOn(day, out))} le ${DAYS[day].name}`).join(', ')}`, on: {}, spot: null, under: [start, base - 10.5] })
    if (walls > 0) facts.push({ id: `glass.${id}`, text: `Verre : ${Math.round((100 * glass) / walls)} % de la façade`, on: {}, spot: null, under: [start, base - 15.2] })
    targets.push(...targetsOf(subject, view, onPaper).map((target) => ({ ...target, at: target.on.at! })))

    if (!choices.hides?.includes('people')) {
      const door = entrancesOf(subject).find((bay) => facing(bay.out, towards) > 0.9)
      // Beside the door, or else beside the building.
      const u = door ? eye.see(door.at)![0] + door.width * 0.5 + 0.9 : to + 0.45
      person(pad, onPaper([u, heightOn(line, u)]), scale, i % 2 ? 1 : -1)
    }
  })
  if (top !== null) facts.push({ id: 'height', text: `Hauteur ${metres(top)}`, on: {}, spot: null })
  facts.push({ id: 'light', text: `Ombres de dessin, à 45°${sun ? '. Heures de soleil sans les masques' : ''}`, on: {}, spot: null })

  return {
    pad, facts, targets,
    spotOf: (on) => {
      const place = placeOf(subject, on)
      if (!place) return null
      const far = ({ at }: { at: Place }) => Math.hypot(at[0] - place[0], at[1] - place[1], at[2] - place[2])
      const [nearest] = targets.filter((target) => on.element === undefined || target.on.element === on.element).sort((a, b) => far(a) - far(b))
      return nearest && (on.element !== undefined || far(nearest) < NEAR) ? nearest.spot : null
    },
    missing: [
      ...(top === null ? ['Hauteur du bâtiment non écrite : il manque un niveau.'] : []),
      ...(sun ? [] : ['Heures de soleil non écrites : donnez le nord et le lieu du projet.']),
      ...land.notes,
    ],
  }
}

/** The line of the ground along a façade, from one place to another. `nearest` is the distance of the building. */
function groundAgainst({ land: { terrain, level } }: Subject, towards: number, nearest: number): (from: number, to: number) => Point[] {
  const all = terrain ? landInFacade({ terrain, level }, towards, nearest).top.map(({ points }) => points) : []
  return (from, to) => {
    const points = all.flatMap((part) => partsOf(part, [stripOf(from, to)], 'inside')).flat()
    const [first, last] = [points[0]?.[1] ?? 0, points.at(-1)?.[1] ?? 0]
    const line: Point[] = [[from, first], ...points, [to, last]]
    return line.filter((at, i) => i === 0 || i === line.length - 1 || !isBetween(line[i - 1]!, at, line[i + 1]!))
  }
}

const isBetween = ([ax, ay]: Point, [x, y]: Point, [bx, by]: Point) => Math.abs((x - ax) * (by - ay) - (y - ay) * (bx - ax)) < 1e-6

/** The height of a line at a place. */
function heightOn(line: readonly Point[], u: number): number {
  const next = Math.max(1, line.findIndex(([x]) => x >= u))
  const [[ax, ay], [bx, by]] = [line[next - 1]!, line[next]!]
  return bx - ax < 1e-9 ? by : ay + ((by - ay) * (u - ax)) / (bx - ax)
}

const facing = ([x, y]: Point, towards: number) => -(x * Math.cos((towards * Math.PI) / 180) + y * Math.sin((towards * Math.PI) / 180))

function drawFace(pad: Pad, subject: Subject, scene: ReturnType<typeof sceneOf>, eye: Eye, onPaper: (point: Point) => Spot): View {
  const view = scene.seen(eye)
  const [ax, ay] = eye.ahead
  const part = Math.sqrt(1 / 3)
  // From the left of the page, from above and from behind the one who draws, by as much each.
  const sun: Place = [(-ay - ax) * part, (ax - ay) * part, part]
  drawView(pad, scene, view, { onPaper, sun, flat: 0, isFront: true })
  for (const { from, to, weight } of railsOf(subject)) for (const [a, b] of view.visible(from, to)) pad.line(onPaper(a), onPaper(b), weight === 'edge' ? 'fold' : 'thin')
  for (const { from, to } of panesOf(subject)) for (const [a, b] of view.visible(from, to)) pad.line(onPaper(a), onPaper(b), 'thin', { isLoose: false })
  return view
}

/** The façades of the project, or the four sides of the longest wall. The one with the way in comes first, then around the building. */
function facesOf(subject: Subject): Face[] {
  const { project, sides, north } = subject
  const walls = (towards: number) => sides.reduce((total, { out, area }) => total + area * Math.max(0, facing(out, towards)), 0)
  const turn = (degrees: number) => ((degrees % 360) + 360) % 360
  const own = Object.values(project.elevations).map(({ id, name, towards }) => ({ id, name, towards: turn(towards) }))
  const [longest] = [...sides].sort((a, b) => b.area - a.area)
  if (!longest) return []
  const axis = Math.round((Math.atan2(-longest.out[1], -longest.out[0]) * 180) / Math.PI)
  const all = own.length > 0 ? own : [0, 90, 180, 270].map((by): Face => {
    const towards = turn(axis + by)
    const out: Point = [-Math.cos((towards * Math.PI) / 180), -Math.sin((towards * Math.PI) / 180)]
    return { id: String(by), name: north === null ? `Façade ${by / 90 + 1}` : `Façade ${compassName(out, north)}`, towards }
  })
  const shown = all.filter(({ towards }) => walls(towards) > 0).sort((a, b) => walls(b.towards) - walls(a.towards)).slice(0, MOST)
  const [entrance] = entrancesOf(subject)
  const first = entrance ? shown.reduce((best, face) => (facing(entrance.out, face.towards) > facing(entrance.out, best.towards) ? face : best)) : shown[0]
  return shown.sort((a, b) => turn(a.towards - first!.towards) - turn(b.towards - first!.towards))
}
