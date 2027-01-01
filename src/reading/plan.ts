import { apply } from '../core'
import type { Command, Element, Opening, Point, Project, Storey } from '../core/types'
import { clean, find } from '../core/values'
import { cross, gap, minus, nearestOn, towards, wholeTurn } from '../edit/plane'
import { assemblyFor } from './assemblies'
import { figureOf, pairOf } from './figures'
import { topsOf, type Tops } from './heights'
import { elementId } from './ids'
import { lettersOf } from './names'
import type { Note, Of, Step, Thing } from './types'
import { between, count, figureBeside, seenAt, UNKNOWN, written, type Source } from './values'
import { drawnWalls, squared, type DrawnWall } from './walls'

/** An opening this far from its wall was given to the wrong one, in metres. */
const FAR = 0.8
/** A jamb this close to the end of its wall is at its end: the corner was seen a little off, in metres. */
const BESIDE = 0.02

interface Plan {
  project: Project
  storey: Storey
  source: Source
  tops: Tops
  note(thing: Thing, text: string): void
}

/** What a plan adds to its storey. Every length that nobody wrote and that cannot be measured stays unknown. */
export function planSteps(start: Project, storey: Storey, source: Source, things: readonly Thing[]): { steps: Step[]; notes: Note[] } {
  const notes: Note[] = []
  const tops = topsOf(start, storey)
  let project = start
  const plan = (): Plan => ({ project, storey, source, tops, note: (thing, text) => notes.push({ sheet: source.sheet, at: thing.at, text }) })
  const walls = drawnWalls(things, source.place, source.unit)
  const steps: Step[] = []
  const add = (thing: Thing, commands: Command[]) => {
    if (commands.length === 0) return
    steps.push({ thing: thing.id, commands })
    // The next walls find the compositions that the first ones brought.
    const result = apply(project, commands, 'claude')
    if (result.ok) project = result.project
  }
  for (const wall of walls) add(wall.thing, [...(steps.length === 0 ? tops.commands : []), ...wallCommands(plan(), wall)])
  const hasWalls = steps.length > 0
  for (const thing of things) {
    if (thing.kind === 'wall') {
      if (!walls.some((wall) => wall.thing === thing)) plan().note(thing, 'Ce mur est trop court pour être repris.')
      continue
    }
    const commands = commandsOf(plan(), thing, walls)
    add(thing, !hasWalls && steps.length === 0 && commands.length > 0 ? [...tops.commands, ...commands] : commands)
  }
  return { steps, notes }
}

const element = (entry: Element): Command => ({ do: 'add', to: 'elements', entry: { ...entry } })

function wallCommands({ project, storey, source, tops }: Plan, { thing, points }: DrawnWall): Command[] {
  const external = thing.role === 'external'
  const assembly = assemblyFor(project, source, thing)
  return [...assembly.commands, element({
    id: elementId(source.sheet, thing.id), type: 'wall', storey: storey.id, seen: seenOf(source, thing, thing.points),
    path: { points: points.map(source.place.lay) }, assembly: assembly.id, line: external ? 'right' : 'centre', external,
    base: { level: storey.level }, top: external ? tops.facade : tops.inside,
  })]
}

function commandsOf(plan: Plan, thing: Thing, walls: readonly DrawnWall[]): Command[] {
  const { project, storey, source, tops } = plan
  const { metres, lay, turn, precision } = source.place
  const line = (points: readonly Point[]) => ({ points: squared(points.map(metres), precision).map(lay) })
  const base = { id: elementId(source.sheet, thing.id), storey: storey.id }
  const floor = { level: storey.level }
  switch (thing.kind) {
    case 'opening': return openingCommands(plan, thing, walls)
    case 'room': return [element({
      ...base, type: 'room', name: thing.name, at: lay(metres(thing.at)), use: thing.use, seen: seenAt(source, thing.at, thing.certainty, true), ...printed(source, thing),
    })]
    case 'stair': {
      // What is drawn on the last storey is the top of the stair that comes from below.
      const next = Object.values(project.storeys).filter(({ order }) => order > storey.order).sort((a, b) => a.order - b.order)[0]
      if (!next) return []
      return [element({
        ...base, type: 'stair', seen: seenOf(source, thing, thing.points), path: line(thing.points), from: floor, to: { level: next.level },
        width: written(source, thing.width, thing.at, thing.certainty), risers: thing.risers ? count(source.sheet, thing.risers, thing.at, thing.certainty) : UNKNOWN,
        thickness: UNKNOWN,
      })]
    }
    case 'block': {
      const shape = { outline: { points: box(metres(thing.ends[0]), metres(thing.ends[1])).map(lay) }, base: floor, top: tops.inside, seen: seenOf(source, thing, thing.ends) }
      return [element(thing.type === 'pillar' ? { ...base, type: 'pillar', ...shape } : { ...base, type: 'lift', ...shape })]
    }
    case 'railing': return [element({
      ...base, type: 'railing', seen: seenOf(source, thing, thing.points), path: line(thing.points), base: floor, style: 'bars',
      height: written(source, thing.height, thing.at, thing.certainty),
    })]
    case 'item': return [element({
      ...base, type: 'item', model: thing.model, at: lay(metres(thing.at)), rotation: wholeTurn(thing.rotation + turn), seen: seenAt(source, thing.at, thing.certainty),
    })]
    case 'section': {
      const letters = lettersOf(thing.name)
      if (Object.values(project.sections).some(({ name }) => lettersOf(name) === letters)) return []
      return [{ do: 'add', to: 'sections', entry: { id: base.id, name: `Coupe ${thing.name}`, from: lay(metres(thing.ends[0])), to: lay(metres(thing.ends[1])) } }]
    }
    default: return []
  }
}

function openingCommands({ project, source, note }: Plan, thing: Of<'opening'>, walls: readonly DrawnWall[]): Command[] {
  const wall = walls.find((one) => one.thing.id === thing.wall)
  if (!wall || !find(project.elements, elementId(source.sheet, wall.thing.id))) {
    note(thing, "Le mur de cette ouverture n'est pas connu : elle n'est pas reprise.")
    return []
  }
  const { place } = source
  const jambs = jambsOf(source, thing.ends)
  const spots = thing.ends.map((at, i) => ({ at, ...alongWall(wall.points, jambs[i]!) }))
  const [first, last] = [...spots].sort((a, b) => a.along - b.along) as [typeof spots[0] & object, typeof spots[0] & object]
  if (Math.max(first.gap, last.gap) > FAR || last.along - first.along < BESIDE) {
    note(thing, "Cette ouverture n'est pas sur le mur que la lecture indique : elle n'est pas reprise.")
    return []
  }
  const pair = thing.width && !thing.height ? pairOf(thing.width) : null
  const [widthText, heightText] = pair ?? [thing.width, thing.height]
  const drawn = last.along - first.along
  const width = widthText ? written(source, widthText, thing.at, thing.certainty, drawn) : between(source, [first.at, last.at], clean(drawn), thing.at, thing.certainty)
  const from = first.along < BESIDE ? 0 : first.along
  const start = wall.points[0] === wall.thing.points[0] ? wall.thing.points[0]! : startOf(wall, place.metres)
  const position = between(source, [start, first.at], clean(from), thing.at, thing.certainty)
  const entry: Opening = {
    id: elementId(source.sheet, thing.id), type: 'opening', storey: find(project.elements, elementId(source.sheet, wall.thing.id))!.storey, wall: elementId(source.sheet, wall.thing.id),
    kind: thing.type, position, width, height: written(source, heightText, thing.at, thing.certainty), sill: written(source, thing.sill, thing.at, thing.certainty),
    seen: seenOf(source, thing, thing.ends),
    ...(thing.type === 'door' && thing.swing && { leaf: leafOf(thing.ends[0] === first.at, wall, place.metres(thing.ends[0]), place.metres(thing.swing)) }),
  }
  return [element(entry)]
}

/** Where an opening starts and ends. A figure that runs along it is surer than the nearest ends of other figures. */
function jambsOf(source: Source, ends: readonly [Point, Point]): Point[] {
  const { place } = source
  const beside = figureBeside(source, ...ends)
  return ends.map((at) => {
    const jamb = place.metres(at)
    if (!beside) return jamb
    const axis = Math.abs(ends[0][0] - ends[1][0]) > Math.abs(ends[0][1] - ends[1][1]) ? 0 : 1
    const places = beside.figure.ends.map((end) => place.metres(end)[axis])
    const from = place.measured(at)[axis]
    const exact = Math.abs(places[0]! - from) < Math.abs(places[1]! - from) ? places[0]! : places[1]!
    return axis === 0 ? [exact, jamb[1]] : [jamb[0], exact]
  })
}

/** The end of the wall on the picture that is the start of its path: a façade may have been turned round. */
function startOf({ thing, points }: DrawnWall, metres: (at: Point) => Point): Point {
  const [a, b] = [thing.points[0]!, thing.points.at(-1)!]
  return gap(metres(a), points[0]!) <= gap(metres(b), points[0]!) ? a : b
}

function leafOf(isHingeFirst: boolean, { points }: DrawnWall, hinge: Point, swing: Point): NonNullable<Opening['leaf']> {
  const { direction } = alongWall(points, hinge)
  return { hinge: isHingeFirst ? 'start' : 'end', side: cross(direction, minus(swing, hinge)) > 0 ? 'left' : 'right' }
}

/** The place on a wall that is nearest to a point, and its distance from the start of the path. */
export function alongWall(points: readonly Point[], at: Point): { along: number; gap: number; direction: Point } {
  let [before, best] = [0, { along: 0, gap: Infinity, direction: [1, 0] as Point }]
  points.slice(1).forEach((b, i) => {
    const a = points[i]!
    const spot = nearestOn(at, a, b)
    if (spot.gap < best.gap) best = { along: before + spot.along, gap: spot.gap, direction: towards(a, b) }
    before += gap(a, b)
  })
  return best
}

const box = ([a, b]: Point, [c, d]: Point): Point[] => {
  const [left, right, bottom, top] = [Math.min(a, c), Math.max(a, c), Math.min(b, d), Math.max(b, d)]
  return [[left, bottom], [right, bottom], [right, top], [left, top]]
}

function printed({ sheet }: Source, { at, area }: Of<'room'>) {
  const figure = area === undefined ? null : figureOf(area.replace(/\s*m\s*[²2]\s*$/i, ''))
  return figure && figure.number > 0 ? { printedArea: { value: figure.number, origin: { kind: 'written', sheet, at, text: area! } as const } } : {}
}

const seenOf = (source: Source, { at, certainty }: Thing, points: readonly Point[]) => seenAt(source, at, certainty, points.every(source.place.isWritten))


