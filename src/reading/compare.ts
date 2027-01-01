import { capital, elementName, metres } from '../core/french'
import type { Command, Element, Id, Opening, Point, Project, Wall } from '../core/types'
import { clean, find, resolve } from '../core/values'
import { from as going, gap, nearestOn } from '../edit/plane'
import { pathLength, pointAt, storeyPlan } from '../plan'
import { contains, type Polygon } from '../plan/polygon'
import { elementId } from './ids'
import { readLines } from './lines'
import { placingOf } from './place'
import { planSteps } from './plan'
import { laidOut } from './propose'
import type { KeptReading, Note, Thing } from './types'
import type { Source } from './values'

/** One difference between a newer plan and the project, to be taken or left. */
export interface Difference {
  id: string
  kind: 'added' | 'removed' | 'changed'
  /** In French. */
  text: string
  /** On the sheet, in its pixels. Null for what the sheet no longer shows. */
  at: Point | null
  /** In the project. Null for what it does not have yet. */
  element: Id | null
  /** What takes the newer sheet over. What it gives is proposed. */
  commands: Command[]
}

/** In metres: an opening further than this from another one is another opening, and a smaller move is only the eye. */
const OTHER = 0.5
const MOVED = 0.02

/** What changed on a plan since the project was drawn. The sheet is laid on the walls that are there. Null when its scale is not known. */
export function compare(project: Project, kept: KeptReading): { differences: Difference[]; notes: Note[] } | null {
  const sheet = find(project.sheets, kept.sheet)
  const storey = sheet?.shows.kind === 'plan' ? find(project.storeys, sheet.shows.storey) : undefined
  const { reading } = readLines(kept)
  const placing = sheet && placingOf(reading, kept.parts, sheet)
  if (!sheet || !storey || !placing) return null
  const laid = laidOut(project, sheet, storey.id, reading, placing.place)
  const source: Source = { sheet: sheet.id, unit: reading.unit, scale: placing.scale, place: laid.place }
  const near = Math.max(MOVED, laid.place.precision)

  const own = Object.values(project.elements).filter((element) => element.storey === storey.id)
  const walls = own.filter((element) => element.type === 'wall')
  const shapes = storeyPlan(project, storey.id).walls
  const { steps } = planSteps(project, storey, source, reading.things)
  const entries = new Map(steps.flatMap(({ thing, commands }) => commands.flatMap((command) =>
    (command.do === 'add' && command.to === 'elements' && command.entry.id === elementId(sheet.id, thing) ? [[thing, { entry: command.entry as unknown as Element, commands }] as const] : []))))
  const things = new Map(reading.things.map((thing) => [thing.id, thing]))

  const differences: Difference[] = []
  const say = (kind: Difference['kind'], text: string, thing: Thing | null, element: Element | null, commands: Command[]) =>
    differences.push({ id: `${kind}:${element?.id ?? thing!.id}`, kind, text: capital(text), at: thing?.at ?? null, element: element?.id ?? null, commands })

  /** The wall of the project that runs under a wall of the sheet. */
  const under = new Map<Id, Wall>()
  const isSeen = new Set<Id>()
  for (const [thing, { entry, commands }] of entries) {
    if (entry.type !== 'wall') continue
    const samples = samplesOf(entry)
    const there = walls.filter((wall) => samples.filter((at) => isOn(wall, shapes.get(wall.id), at, near)).length * 2 > samples.length)
    there.forEach(({ id }) => isSeen.add(id))
    if (there[0]) under.set(thing, there[0])
    else say('added', `un mur de ${metres(pathLength(entry.path))} en plus`, things.get(thing)!, null, commands)
  }
  const drawn = [...entries.values()].flatMap(({ entry }) => (entry.type === 'wall' ? [entry] : []))
  const gone = walls.filter((wall) => !isSeen.has(wall.id) && samplesOf(wall).every((at) => !drawn.some((other) => distanceTo(other, at) <= OTHER)))
  for (const wall of gone) {
    const openings = own.filter((element) => element.type === 'opening' && element.wall === wall.id)
    say('removed', `${elementName(project, wall)} n'est plus sur la feuille`, null, wall, [...openings, wall].map(({ id }): Command => ({ do: 'remove', from: 'elements', id })))
  }

  const openings = own.filter((element): element is Opening => element.type === 'opening' && !gone.some(({ id }) => id === element.wall))
  const taken = new Set<Id>()
  for (const [id, { entry, commands }] of entries) {
    const thing = things.get(id)!
    if (entry.type !== 'opening' || thing.kind !== 'opening') continue
    const wall = under.get(thing.wall!)
    if (!wall) {
      // Its wall is new too: both are taken together.
      const added = differences.find((one) => one.id === `added:${thing.wall}`)
      added?.commands.push(...commands)
      continue
    }
    const at = middleOf(project, entry, drawn.find((one) => one.id === entry.wall)!)
    const position = alongOf(wall, at)
    const width = resolve(project, entry.width)!
    const there = openings.filter((one) => one.wall === wall.id && !taken.has(one.id)).map((one) => ({ one, far: gap(middleOf(project, one, wall), at) })).sort((a, b) => a.far - b.far)[0]
    if (!there || there.far > OTHER) {
      say('added', `${elementName(project, { ...entry, storey: '' })} de ${metres(width)} en plus`, thing, null,
        [{ do: 'add', to: 'elements', entry: { ...entry, wall: wall.id, position: { ...entry.position, value: clean(position - width / 2) } } }])
      continue
    }
    const { one } = there
    taken.add(one.id)
    const before = resolve(project, one.width)
    const name = elementName(project, one)
    const isWritten = 'status' in entry.width && entry.width.status !== 'unknown' && entry.width.origin.kind === 'written'
    if (before !== undefined && Math.abs(before - width) > (isWritten ? MOVED / 2 : near)) {
      say('changed', `${name} : ${metres(width)} de large au lieu de ${metres(before)}`, thing, one, [
        { do: 'set', in: 'elements', id: one.id, field: ['width'], to: entry.width },
        { do: 'set', in: 'elements', id: one.id, field: ['position'], to: { ...entry.position, value: clean(position - width / 2) } },
      ])
    } else if (there.far > near) {
      say('changed', `${name} : déplacée de ${metres(there.far)}`, thing, one,
        [{ do: 'set', in: 'elements', id: one.id, field: ['position'], to: { ...entry.position, value: clean(position - (before ?? width) / 2) } }])
    }
  }
  for (const opening of openings) if (!taken.has(opening.id)) {
    say('removed', `${elementName(project, opening)} n'est plus sur la feuille`, null, opening, [{ do: 'remove', from: 'elements', id: opening.id }])
  }

  const rooms = own.filter((element) => element.type === 'room')
  for (const [id, { entry, commands }] of entries) {
    if (entry.type !== 'room') continue
    const shape = roomAt(project, storey.id, rooms.map((room) => room.id), entry.at)
    const room = rooms.find((one) => one.id === shape) ?? rooms.find(({ name }) => name === entry.name)
    if (!room) say('added', `la pièce « ${entry.name} » en plus`, things.get(id)!, null, commands)
    else if ((room.name ?? '').toLowerCase() !== entry.name!.toLowerCase()) {
      say('changed', `${elementName(project, room)} s'appelle maintenant « ${entry.name} »`, things.get(id)!, room, [{ do: 'set', in: 'elements', id: room.id, field: ['name'], to: entry.name }])
    }
  }
  return { differences, notes: laid.notes }
}

const samplesOf = ({ path }: Wall): Point[] => {
  const length = pathLength(path)
  return [0.15, 0.35, 0.5, 0.65, 0.85].map((share) => pointAt(path, share * length).at)
}

/** On the wall itself, whichever of its faces is drawn. */
function isOn(wall: Wall, shape: { ok: true; outline: Polygon } | { ok: false } | undefined, at: Point, near: number): boolean {
  return shape?.ok ? contains(shape.outline, at, near) : distanceTo(wall, at) <= OTHER / 2
}

const distanceTo = ({ path: { points } }: Wall, at: Point) => Math.min(...points.slice(1).map((b, i) => nearestOn(at, points[i]!, b).gap))

const middleOf = (project: Project, { position, width }: Opening, { path }: Wall): Point => {
  const [from, wide] = [resolve(project, position) ?? 0, resolve(project, width) ?? 0]
  return pointAt(path, from + wide / 2).at
}

function alongOf({ path: { points } }: Wall, at: Point): number {
  let [before, best] = [0, { gap: Infinity, along: 0 }]
  points.slice(1).forEach((b, i) => {
    const spot = nearestOn(at, points[i]!, b)
    if (spot.gap < best.gap) best = { gap: spot.gap, along: before + spot.along }
    before += gap(points[i]!, b)
  })
  return best.along
}

/** The room whose walls hold a place. */
function roomAt(project: Project, storey: Id, rooms: readonly Id[], at: Point): Id | undefined {
  return storeyPlan(project, storey).rooms.find(({ id, boundary }) => rooms.includes(id) && boundary && contains(boundary, at))?.id
}
