import { apply } from '../core'
import type { Command, Element, Opening, Param, Point, Project, Storey } from '../core/types'
import { clean, find, known } from '../core/values'
import { cross, gap, minus, nearestOn, towards, wholeTurn } from '../edit/plane'
import { passingOn } from '../plan/passing'
import { contains } from '../plan/polygon'
import { wallsUnder } from './along'
import { assemblyFor, plateAssembly } from './assemblies'
import { bulgesOf, slabAround, straightOf } from './curves'
import { figureOf, pairOf } from './figures'
import { eavesOf, isHalf, storeysOver, topsOf, type Tops } from './heights'
import { elementId } from './ids'
import { lettersOf } from './names'
import type { Drawn, Note, Of, Step, Thing } from './types'
import { between, count, figureBeside, said, seenAt, slopeOf, UNKNOWN, written, type Said, type Source } from './values'
import { drawnWalls, onWalls, squared, upToWalls, type DrawnWall } from './walls'

/** An opening this far from its wall was given to the wrong one, in metres. */
const FAR = 0.8
/** A jamb this close to the end of its wall is at its end: the corner was seen a little off, in metres. */
const BESIDE = 0.02
/** Two drawings of the same flight start and end this close to each other, in metres. */
const SAME = 0.3

interface Plan {
  project: Project
  storey: Storey
  source: Source
  tops: Tops
  things: readonly Thing[]
  note(thing: Thing, text: string): void
}

/** What a plan adds to its storey. Every length that nobody wrote and that cannot be measured stays unknown. */
export function planSteps(start: Project, storey: Storey, source: Source, things: readonly Thing[]): { steps: Step[]; notes: Note[] } {
  const notes: Note[] = []
  const tops = topsOf(start, storey)
  let project = start
  const plan = (): Plan => ({ project, storey, source, tops, things, note: (thing, text) => notes.push({ sheet: source.sheet, at: thing.at, text }) })
  const drawn = drawnWalls(things, source.place, source.unit)
  const walls = drawn.filter(isNewHere(start, storey, source))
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
      if (!drawn.some((wall) => wall.thing === thing)) plan().note(thing, 'Ce mur est trop court pour être repris.')
      else if (!walls.some((wall) => wall.thing === thing)) plan().note(thing, "Ce mur vient d'un autre étage, où il est déjà dessiné : il n'est pas repris ici.")
      continue
    }
    const commands = commandsOf(plan(), thing, walls)
    add(thing, !hasWalls && steps.length === 0 && commands.length > 0 ? [...tops.commands, ...commands] : commands)
  }
  return { steps, notes }
}

/** Whether a wall is not drawn yet: those of a double height are on the plans of both storeys. */
function isNewHere(project: Project, { id }: Storey, { place: { lay, precision } }: Source) {
  const under = wallsUnder(project, id, passingOn(project, id).through.filter((one) => one.type === 'wall'), precision)
  return ({ points, bulges }: DrawnWall) => under({ points: points.map(lay), ...(bulges && { bulges }) }).length === 0
}

const element = (entry: Element): Command => ({ do: 'add', to: 'elements', entry: { ...entry } })

function wallCommands({ project, storey, source, tops }: Plan, { thing, points, bulges }: DrawnWall): Command[] {
  const external = thing.role === 'external'
  const assembly = assemblyFor(project, source, thing)
  return [...assembly.commands, element({
    id: elementId(source.sheet, thing.id), type: 'wall', storey: storey.id, seen: seenOf(source, thing, thing.points),
    path: { points: points.map(source.place.lay), ...(bulges && { bulges }) }, assembly: assembly.id, line: external ? 'right' : 'centre', external,
    base: { level: storey.level }, top: external ? tops.facade : tops.inside,
  })]
}

function commandsOf(plan: Plan, thing: Thing, walls: readonly DrawnWall[]): Command[] {
  const { project, storey, source, tops } = plan
  const { metres, lay, turn, precision } = source.place
  const laid = (drawn: Drawn, points: readonly Point[]) => ({ points: points.map(lay), ...bulgesOf(drawn, points, source.place) })
  const own = (drawn: Drawn) => {
    const points = squared(drawn.points.map(metres), precision)
    return { points, ...bulgesOf(drawn, points, source.place) }
  }
  const line = (drawn: Drawn) => laid(drawn, own(drawn).points)
  const outline = (drawn: Drawn) => laid(drawn, onWalls(aroundOf(drawn.points.map(metres), precision), walls, precision))
  const base = { id: elementId(source.sheet, thing.id), storey: storey.id }
  const floor = { level: storey.level }
  switch (thing.kind) {
    case 'opening': return openingCommands(plan, thing, walls)
    case 'room': return [element({
      ...base, type: 'room', name: thing.name, at: lay(metres(thing.at)), use: thing.use, seen: seenAt(source, thing.at, thing.certainty, true), ...printed(source, thing),
    })]
    case 'limit': return [element({ ...base, type: 'limit', path: laid(thing, upToWalls(own(thing), walls, precision).points), seen: seenOf(source, thing, thing.points) })]
    case 'stair': {
      // What is drawn on the last storey is the top of the stair that comes from below.
      const next = storeysOver(project, storey)[0]?.storey
      const path = line(thing)
      if (!next || isArrival(project, storey, path.points)) return []
      return [element({
        ...base, type: 'stair', seen: seenOf(source, thing, thing.points), path, from: floor, to: { level: next.level },
        width: written(source, said(thing, 'width'), thing.at, thing.certainty), risers: count(source.sheet, said(thing, 'risers'), thing.at, thing.certainty),
        thickness: UNKNOWN,
      })]
    }
    case 'slab': {
      const assembly = plateAssembly(project, 'slab')
      const holes = plan.things.filter((one) => one.kind === 'hole').filter((hole) => slabAround(plan.things, hole) === thing)
      return [...assembly.commands, element({
        ...base, type: 'slab', outline: outline(thing), holes: holes.map(outline), assembly: assembly.id, top: floor, seen: seenOf(source, thing, thing.points),
      })]
    }
    case 'hole': {
      if (!slabAround(plan.things, thing)) plan.note(thing, "Cette trémie n'est dans aucun plancher lu : elle n'est pas reprise.")
      return []
    }
    case 'roof': {
      const [assembly, eaves] = [plateAssembly(project, 'roof'), eavesOf(project, storey)]
      const slopes = thing.slopes?.flatMap((slope, side): Array<[number, Param]> => (slope === null ? [] : [[side, slopeOf(source.sheet, slope, thing.at, thing.certainty)]]))
      return [...assembly.commands, ...eaves.commands, element({
        ...base, type: 'roof', outline: outline(thing), holes: [], assembly: assembly.id, top: eaves.top, slopes: Object.fromEntries(slopes ?? []), seen: seenOf(source, thing, thing.points),
      })]
    }
    case 'block': {
      const shape = { outline: { points: box(metres(thing.ends[0]), metres(thing.ends[1])).map(lay) }, base: floor, top: tops.inside, seen: seenOf(source, thing, thing.ends) }
      return [element(thing.type === 'pillar' ? { ...base, type: 'pillar', ...shape } : { ...base, type: 'lift', ...shape })]
    }
    case 'railing': return [element({
      ...base, type: 'railing', seen: seenOf(source, thing, thing.points), path: line(thing), base: floor, style: 'bars',
      height: written(source, said(thing, 'height'), thing.at, thing.certainty),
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
  const line = straightOf(wall)
  const spots = thing.ends.map((at, i) => ({ at, ...alongWall(line, jambs[i]!) }))
  const [first, last] = [...spots].sort((a, b) => a.along - b.along) as [typeof spots[0] & object, typeof spots[0] & object]
  if (Math.max(first.gap, last.gap) > FAR || last.along - first.along < BESIDE) {
    note(thing, "Cette ouverture n'est pas sur le mur que la lecture indique : elle n'est pas reprise.")
    return []
  }
  const [wide, high] = sizesOf(thing)
  const drawn = last.along - first.along
  const width = wide.text ? written(source, wide, thing.at, thing.certainty, drawn) : between(source, [first.at, last.at], clean(drawn), thing.at, thing.certainty)
  const from = first.along < BESIDE ? 0 : first.along
  const start = wall.points[0] === wall.thing.points[0] ? wall.thing.points[0]! : startOf(wall, place.metres)
  const position = between(source, [start, first.at], clean(from), thing.at, thing.certainty)
  const entry: Opening = {
    id: elementId(source.sheet, thing.id), type: 'opening', storey: find(project.elements, elementId(source.sheet, wall.thing.id))!.storey, wall: elementId(source.sheet, wall.thing.id),
    kind: thing.type, position, width, height: written(source, high, thing.at, thing.certainty), sill: written(source, said(thing, 'sill'), thing.at, thing.certainty),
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

function leafOf(isHingeFirst: boolean, wall: DrawnWall, hinge: Point, swing: Point): NonNullable<Opening['leaf']> {
  const { direction } = alongWall(straightOf(wall), hinge)
  return { hinge: isHingeFirst ? 'start' : 'end', side: cross(direction, minus(swing, hinge)) > 0 ? 'left' : 'right' }
}

/** The width and the height of an opening: « 90/210 » is both. */
function sizesOf(thing: Of<'opening'>): readonly [Said, Said] {
  const pairs = thing.height ? [] : [thing.width, thing.others?.width].map((text) => (text === undefined ? null : pairOf(text)))
  const [pair, other] = pairs
  return pair ? [{ text: pair[0], other: other?.[0] }, { text: pair[1], other: other?.[1] }] : [said(thing, 'width'), said(thing, 'height')]
}

/** Where the flight that climbs from the other half of a split level ends, it is drawn once more. */
const isArrival = (project: Project, storey: Storey, path: readonly Point[]) => Object.values(project.elements).some((one) => {
  if (one.type !== 'stair' || one.to.level !== storey.level) return false
  const [from, to] = [one.from.level, one.to.level].map((level) => known(find(project.levels, level)?.elevation))
  const ends = [one.path.points[0]!, one.path.points.at(-1)!]
  return isHalf(from === undefined || to === undefined ? undefined : to - from) && [path, path.toReversed()].some((points) => gap(points[0]!, ends[0]!) <= SAME && gap(points.at(-1)!, ends[1]!) <= SAME)
})

/** An outline, straight along the sheet where it was meant to be, its last side included. */
function aroundOf(points: readonly Point[], precision: number): Point[] {
  const [, ...around] = squared([...points, points[0]!], precision)
  return [around.at(-1)!, ...around.slice(0, -1)]
}


/** The place on a line that is nearest to a point, and its distance from the start of the line. */
function alongWall(points: readonly Point[], at: Point): { along: number; gap: number; direction: Point } {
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


