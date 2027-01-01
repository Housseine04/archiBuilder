import type { Point, SectionLine } from '../core/types'
import { crossSection } from '../draw/cross-section'
import { fits } from '../draw/place'
import { signed } from '../draw/plan-rooms'
import { region } from '../draw/region'
import { groundIn } from '../draw/section'
import { cavities, crossed, viewOf } from '../draw/section-plane'
import type { Spot } from '../draw/types'
import { boxOf as boxAround, contains, type Polygon } from '../plan/polygon'
import { boxOf, ringAround } from './angle'
import { beamsOf, besideSun, drawRays, sunPlace } from './beams'
import { bodySeen, fromAfar, startingAt, type Place } from './eye'
import { cutEarth, drawEarth } from './earth'
import { person, sunMark } from './figures'
import { write, writtenWidth } from './lettering'
import { createPad, type Pad } from './pad'
import { placeOf, targetsOf } from './places'
import { roomsCut } from './rooms-cut'
import { sceneOf } from './scene'
import { FIELD, scaleFor, type Fact, type Sketch } from './sketch'
import { roomName, type Subject } from './subject'
import { DAYS, type Day } from './sunlight'
import type { Weight } from './tools'

/** The place of the building on the paper, the height of level 0,00, and that of the lowest floor in the ground. In millimetres. */
const PLACE: Spot = [224, 168]
const GROUND = 38
const LOWEST = 26
/** How much of the free space above a building with a cellar goes below it. */
const RAISED = 0.3
/** Behind the cut everything is one step lighter. */
const BEHIND: Record<Weight, Weight> = { cut: 'fold', profile: 'fold', edge: 'fold', fold: 'thin', thin: 'thin', ghost: 'ghost' }
/** Height of the names of the rooms, in millimetres. */
const NAME = 2.5
/** The height that a level takes when it is written, and how far beside it a close one goes. In millimetres. */
const LINE = 5
const ASIDE = 31
/** How far the ground behind the cut is drawn, in metres. */
const AROUND = 15

interface Cut {
  section: SectionLine
  /** True when the project has no section: the line goes through its largest window. */
  isChosen: boolean
}

/** What the plane shows that matters here: how deep the sun comes in, and how the levels stack. */
export function sectionSketch(subject: Subject): Sketch {
  const { hand, volumes, storeys, project, sun, top, choices, land } = subject
  const pad = createPad(hand)
  const found = sectionFor(subject)
  if (!found) return { pad, facts: [], targets: [], spotOf: () => null, missing: ['Coupe non dessinée : aucune ouverture extérieure ne lui donne une place.'] }

  const { section } = found
  const view = viewOf(section)
  const towards = (Math.atan2(view.ahead[1], view.ahead[0]) * 180) / Math.PI
  const eye = startingAt(fromAfar(towards), [section.from[0], section.from[1], 0])
  const box = boxOf(volumes)
  const corners = [[box.minX, box.minY], [box.maxX, box.minY], [box.maxX, box.maxY], [box.minX, box.maxY]].map(([x, y]) => x! * view.right[0] + y! * view.right[1])
  const [left, right] = [Math.min(...corners), Math.max(...corners)]
  const low = storeys.some(({ level }) => level < 0) ? box.low : 0
  const scale = scaleFor([right - left, box.high - low], PLACE)
  const zero = low < 0 ? LOWEST - low * scale + (PLACE[1] - (box.high - low) * scale) * RAISED : GROUND
  const middle = Math.round((left + right) * 2) / 4
  const onPaper = ([u, v]: Point): Spot => [FIELD.width / 2 - 12 + (u - middle) * scale, zero + v * scale]
  const placed = ({ outer, holes }: Polygon) => [outer, ...holes].map((ring) => ring.map(onPaper))
  pad.from(onPaper([0, 0]))

  const bodies = volumes.flatMap((volume) => bodySeen(eye, volume) ?? [])
  const solid = bodies.filter(({ look }) => look.role !== 'glass' && look.role !== 'frame' && look.role !== 'leaf')
  const poche = region([...solid.flatMap(crossSection), ...cavities(project, section, view)])
  const leaves = bodies.filter(({ look }) => look.role === 'leaf').flatMap(crossSection)
  const rooms = storeys.flatMap((floor) => roomsCut(subject, floor, section, poche))
  const earth = cutEarth(subject, section, [...poche, ...rooms.map(({ space }) => space)])

  const scene = sceneOf(volumes, land.terrain ? land.within(ringAround(box, AROUND)) : undefined)
  const seen = scene.seen(eye, 0)
  const isNoon = (day: Day) => sun?.at(day, 12)
  const rays = (['winter', 'summer'] as const).flatMap((day) => {
    const at = isNoon(day)
    return at ? [{ day, at, beams: beamsOf(subject, section, at, [...poche, ...leaves]) }] : []
  })
  const light = rays.filter(({ day }) => day === 'winter').flatMap(({ beams }) => beams.flatMap(({ lit }) => lit))

  const names = rooms.flatMap(({ id, from, to, level, space, isVoid }) => {
    const name = roomName(project, id)
    if (!name || isVoid) return []
    const half = writtenWidth(name, NAME) / 2 + 1.5
    const room: Polygon = { outer: space.outer.map(onPaper), holes: [] }
    const tall = Math.min(boxAround(space.outer).maxY - level, 4)
    // In the shade first, where the strokes can leave a place for it.
    const places = [0.74, 0.62, 0.84, 0.5].flatMap((up) => [0.5, 0.35, 0.65].map((across) => [from + (to - from) * across, level + tall * up] as Point))
      .map((place) => ({ place, at: onPaper(place) })).filter(({ at: [x, y] }) => fits({ minX: x - half, maxX: x + half, minY: y - 1, maxY: y + NAME + 1 }, room))
    const found = places.find(({ place }) => !light.some((one) => contains(one, place, 0.3))) ?? places[0]
    if (!found) return []
    const [x, y] = found.at
    return [{ name, at: found.at, box: [[x - half, y - 1.3], [x + half, y - 1.3], [x + half, y + NAME + 1.5], [x - half, y + NAME + 1.5]] as Spot[] }]
  })
  const gaps = names.map((name) => name.box)
  for (const { space } of rooms) {
    pad.tone(placed(space), 'shade', { angle: 48, strength: 0.75, fade: 0.25, gaps, without: region([space], region([space], light)).flatMap(placed) })
  }
  for (const { plane, rings } of seen.planes) if (plane.role === 'glass') pad.tone(rings.map((ring) => ring.map(onPaper)), 'glass', { angle: 62, strength: 0.3, fade: 0.5, gaps })
  for (const { points, weight } of seen.lines) {
    for (const part of earth.seen(points)) {
      const on = part.map(onPaper)
      if (on.length === 2) pad.line(on[0]!, on[1]!, BEHIND[weight])
      else pad.path(on, BEHIND[weight])
    }
  }

  for (const { day, beams } of rays) drawRays(pad, beams, day, onPaper)
  drawEarth(pad, earth, scale, onPaper)
  for (const polygon of [...poche, ...earth.walls]) pad.fill(placed(polygon))
  for (const body of bodies.filter((one) => !solid.includes(one))) for (const { outer } of crossSection(body)) pad.path(outer.map(onPaper), 'thin', { isClosed: true })
  for (const { name, at } of names) write(pad, [name], at, { size: NAME, align: 'centre' })
<<<<<<< ours
  if (!choices.hides?.includes('people')) {
    for (const [i, { from, to, level }] of widest(rooms.filter(({ isVoid }) => !isVoid)).entries()) person(pad, onPaper([from + (to - from) * (i % 2 ? 0.28 : 0.7), level]), scale, i % 2 ? 1 : -1)
=======
  if (choices.people) {
    for (const [i, { from, to, level }] of widest(rooms).entries()) person(pad, onPaper([from + (to - from) * (i % 2 ? 0.28 : 0.7), level]), scale, i % 2 ? 1 : -1)
>>>>>>> theirs
  }
  levels(pad, subject, onPaper([right, 0])[0] + 9, onPaper)

  const facts: Fact[] = [{ id: 'section', text: found.isChosen ? 'Coupe sur la plus grande baie' : section.name, on: {}, spot: null }]
  for (const { day, at, beams } of rays) {
    const mark = sunPlace(beams, at, view.right, onPaper)
    if (!mark) continue
    sunMark(pad, mark, 3)
    const text = `${DAYS[day].name}, midi : ${Math.round(at.altitude)}°`
<<<<<<< ours
    facts.push({ id: `sun.${day}`, text, on: {}, spot: null, under: besideSun(mark, writtenWidth(text, 2.9), beams.some((beam) => beam.sun[0] < 0), [onPaper([left, 0])[0], onPaper([right, 0])[0]]) })
=======
    facts.push({ id: `sun.${day}`, text, on: {}, spot: null, under: besideSun(mark, writtenWidth(text, 2.9), beams.some((beam) => beam.sun[0] < 0)) })
>>>>>>> theirs
    const deepest = Math.max(0, ...beams.map(({ depth }) => depth))
    if (day === 'winter' && deepest > 0) facts.push({ id: 'depth', text: `À midi le ${DAYS[day].name}, le soleil entre de ${deepest.toFixed(1).replace('.', ',')} m`, on: {}, spot: null })
  }
  return {
    pad, facts, targets: targetsOf(subject, seen, onPaper),
    spotOf: (on) => {
      const place = placeOf(subject, on)
      const at = place && eye.see(place)
      return at && onPaper([at[0], at[1]])
    },
    missing: [
      ...(found.isChosen ? ["Aucune coupe dans le projet : ce croquis coupe la plus grande baie."] : []),
      ...(sun ? [] : ['Rayons du soleil non dessinés : donnez le nord et le lieu du projet.']),
      ...(top === null ? ['Hauteur du bâtiment inconnue : le dernier étage reste sans hauteur.'] : []),
      ...land.notes,
    ],
  }
}

/** The chosen section, or the one that goes through the most glass turned to the sun of midday. */
function sectionFor({ project, choices, bays, sun, volumes }: Subject): Cut | null {
  const sections = Object.values(project.sections).sort((a, b) => (a.id < b.id ? -1 : 1))
  const chosen = sections.find(({ id }) => id === choices.section)
  if (chosen) return { section: chosen, isChosen: false }
  const noon = sun?.at('autumn', 12).towards
  const worth = (section: SectionLine) => {
    const view = viewOf(section)
    return bays.filter(({ isGlazed, polygon, out }) => isGlazed && along(out, view.right) > 0.5 && crossed(section, view, polygon).length > 0)
      .reduce((total, { area, out }) => total + area * (noon ? 1 + 2 * Math.max(0, noon[0] * out[0] + noon[1] * out[1]) : 1), 0)
  }
  const best = sections.map((section) => ({ section, worth: worth(section) })).sort((a, b) => b.worth - a.worth)[0]
  if (best) return { section: best.section, isChosen: false }

  const [bay] = bays.filter(({ isGlazed }) => isGlazed).sort((a, b) => b.area - a.area)
  if (!bay) return null
  const box = boxOf(volumes)
  const reach = Math.hypot(box.maxX - box.minX, box.maxY - box.minY)
  const at = (by: number): Point => [bay.at[0] - bay.out[0] * by, bay.at[1] - bay.out[1] * by]
  return { section: { id: 'croquis', name: 'Coupe', from: at(-reach), to: at(reach) }, isChosen: true }
}

const along = ([x, y]: Point, [dx, dy]: Point) => Math.abs(x * dx + y * dy)

<<<<<<< ours
=======
/** The sun that comes in through one window. */
interface Beam {
  /** The highest and the lowest ray, from the window to where they stop, in metres of the section. */
  rays: [Point, Point][]
  /** What is lit in the room. */
  lit: Polygon[]
  /** How far from the window the sun reaches. */
  depth: number
  /** Towards the sun, in the plane of the section. */
  sun: Point
}

function beamsOf({ bays }: Subject, section: SectionLine, { towards }: SunAt, poche: readonly Polygon[]): Beam[] {
  const view = viewOf(section)
  const sun: Point = [towards[0] * view.right[0] + towards[1] * view.right[1], towards[2]]
  if (Math.abs(sun[0]) < 0.1 || sun[1] <= 0) return []
  const sides = poche.flatMap(({ outer, holes }) => [outer, ...holes]).flatMap((ring) => ring.map((a, i) => [a, ring[(i + 1) % ring.length]!] as const))
  return bays.flatMap((bay: Bay): Beam[] => {
    const facing = bay.out[0] * view.right[0] + bay.out[1] * view.right[1]
    const [span] = crossed(section, view, bay.polygon)
    if (!bay.isGlazed || !span || Math.abs(facing) < 0.5 || facing * sun[0] <= 0) return []
    const [outside, inside] = facing > 0 ? [Math.max(...span), Math.min(...span)] : [Math.min(...span), Math.max(...span)]
    // The sun has to pass the outer edge of the wall and the inner one.
    const clear = (v: number) => {
      const start: Point = [inside, v]
      return stop(start, sun, sides) === Infinity
    }
    const heights: number[] = []
    for (let v = bay.low + TRIED / 2; v < bay.high; v += TRIED) if (clear(v)) heights.push(v)
    if (heights.length === 0) return []
    const [low, high] = [heights[0]! - TRIED / 2, heights.at(-1)! + TRIED / 2]
    const down: Point = [-sun[0], -sun[1]]
    const at = (v: number, t: number): Point => [inside + down[0] * t, v + down[1] * t]
    const reach = (v: number) => Math.min(stop([inside, v], down, sides), FAR)
    const lit: Polygon[] = runsOf(heights).map((run) => ({ holes: [], outer: ordered(tidy([
      [inside, run[0]!], [inside, run.at(-1)!], ...[...run].reverse().map((v) => at(v, reach(v))),
    ])) }))
    const rays = [high, low].map((v, i): [Point, Point] => {
      const edge = v + (i === 0 ? -1e-3 : 1e-3)
      return [[outside, v + ((outside - inside) * sun[1]) / sun[0]], at(v, reach(edge))]
    })
    return [{ rays, lit, sun, depth: Math.max(...rays.map(([, [u]]) => Math.abs(u - inside))) }]
  })
}

/** Heights that follow each other. */
function runsOf(heights: readonly number[]): number[][] {
  const runs: number[][] = []
  for (const v of heights) {
    const last = runs.at(-1)
    if (last && v - last.at(-1)! < TRIED * 1.5) last.push(v)
    else runs.push([v])
  }
  return runs.filter((run) => run.length > 1)
}

/** How far a ray goes before something stops it. */
function stop([x, y]: Point, [dx, dy]: Point, sides: readonly (readonly [Point, Point])[]): number {
  let least = Infinity
  for (const [[ax, ay], [bx, by]] of sides) {
    const [ex, ey] = [bx - ax, by - ay]
    const cross = dx * ey - dy * ex
    if (Math.abs(cross) < 1e-9) continue
    const t = ((ax - x) * ey - (ay - y) * ex) / cross
    const s = ((ax - x) * dy - (ay - y) * dx) / cross
    if (t > 1e-3 && s >= 0 && s <= 1) least = Math.min(least, t)
  }
  return least
}

const ordered = (ring: Point[]): Point[] => {
  const turn = ring.reduce((sum, [x, y], i) => sum + x * ring[(i + 1) % ring.length]![1] - ring[(i + 1) % ring.length]![0] * y, 0)
  return turn > 0 ? ring : ring.reverse()
}

/** Rays of winter are drawn, those of summer are dashed. Both begin in the sky. */
function drawRays(pad: Pad, beams: readonly Beam[], day: Day, onPaper: (point: Point) => Spot) {
  const dashes = day === 'summer' ? { dashes: [2.4, 1.4] } : {}
  for (const { rays, sun } of beams) {
    for (const [from, to] of rays) {
      const far: Point = [from[0] + sun[0] * 2.2, from[1] + sun[1] * 2.2]
      pad.line(onPaper(far), onPaper(to), day === 'winter' ? 'edge' : 'fold', { colour: 'idea', isLoose: false, ...dashes })
    }
  }
}

/** Where the sun is drawn: on the way of the highest beam, as far as the paper allows. */
function sunPlace(beams: readonly Beam[], { towards }: SunAt, right: Point, onPaper: (point: Point) => Spot): Spot | null {
  const highest = [...beams].sort((a, b) => b.rays[0]![0][1] - a.rays[0]![0][1])[0]
  if (!highest) return null
  const [x, y] = onPaper(highest.rays[0]![0])
  const [dx, dy] = [towards[0] * right[0] + towards[1] * right[1], towards[2]]
  const length = Math.hypot(dx, dy)
  const reach = Math.min(SUN / length, dx < 0 ? (x - 20) / -dx : (FIELD.width - 20 - x) / dx, (FIELD.height - 46 - y) / dy) * length
  return [x + (dx / length) * reach, y + (dy / length) * reach]
}

/** Kept from the edges of the field, in millimetres. */
const EDGE = 11

/** Where the name of a sun begins: on the side from which it comes, where no ray passes, or else below it. */
function besideSun([x, y]: Spot, wide: number, isLeft: boolean): Spot {
  const beside = isLeft ? x - 8 - wide : x + 8
  const last = FIELD.width - EDGE - wide
  return beside >= EDGE && beside <= last ? [beside, y + 1.5] : [Math.min(Math.max(x - wide / 2, EDGE), last), y - 11]
}

/** The ground stops at the outer walls, also beside a basement. */
function earth(pad: Pad, poche: readonly Polygon[], onPaper: (point: Point) => Spot) {
  const ground = groundIn(poche)
  if (!ground) return
  const [[left, y], [right]] = [onPaper([ground[0], 0]), onPaper([ground[1], 0])]
  for (const [from, to] of [[10, left], [right, FIELD.width - 22]] as const) {
    if (to - from < 4) continue
    pad.line([from, y], [to, y], 'cut', { isLoose: false })
    pad.tone([[[from, y], [to, y], [to - 3, y - EARTH], [from + 5, y - EARTH * 0.8]]], 'ground', { angle: 45, strength: 1.2 })
  }
}

>>>>>>> theirs
/** Every level beside the building, with a small triangle that stands on it. */
function levels(pad: Pad, { storeys, top }: Subject, x: number, onPaper: (point: Point) => Spot) {
  const all = [...new Set(storeys.map(({ level }) => level))].map((level) => ({ level, name: storeys.filter((one) => one.level === level).map(({ storey }) => storey.name).join(' · ') }))
  let under = { y: -Infinity, isAside: false }
  for (const { name, level } of [...all, ...(top === null ? [] : [{ name: '', level: top }])]) {
    const y = onPaper([0, level])[1]
    // Two levels that are close are written one beside the other.
    under = { y, isAside: y - under.y < LINE && !under.isAside }
    const at = x + (under.isAside ? ASIDE : 0)
    pad.line([x - 5, y], [at + 30, y], 'thin')
    pad.path([[at + 1.6, y + 2.6], [at, y], [at - 1.6, y + 2.6]], 'fold', { isClosed: true })
    const text = signed(level)
    write(pad, [text], [at + 4, y + 1.4], { size: 2.6 })
    if (name) write(pad, [name], [at + 6 + writtenWidth(text, 2.6), y + 1.4], { size: 2.6, colour: 'idea' })
  }
}

/** One room on each level, for the people who give the scale. */
function widest<T extends { from: number; to: number; level: number }>(rooms: readonly T[]): T[] {
  const byLevel = new Map<number, T>()
  for (const room of rooms) {
    const best = byLevel.get(room.level)
    if (!best || room.to - room.from > best.to - best.from) byLevel.set(room.level, room)
  }
  return [...byLevel.values()]
}
