import type { Point } from '../core/types'
import type { Spot } from '../draw/types'
import { area, type Polygon } from '../plan/polygon'
import { boxOf, ringAround } from './angle'
import { footprintsOf } from './envelope'
import { fromAbove, type Place } from './eye'
import { arrow, bigArrow, northArrow, scaleBar, sunMark } from './figures'
import { write, writtenWidth } from './lettering'
import type { Land } from './land'
import { createPad, type Pad } from './pad'
import { drawPlot, groundText } from './plot'
import { placeOf, targetsOf } from './places'
import { railsOf } from './rails'
import { prism } from './prism'
import { drawView } from './render'
import { sceneOf } from './scene'
import { FIELD, scaleFor, type Fact, type Sketch } from './sketch'
import { entrancesOf, roomName, type Bay, type Neighbour, type Side, type Subject } from './subject'
import { compassName, DAYS, duration, type Day, type Sun } from './sunlight'

/** The middle of the building on the paper, the place it has there, and the circle of the horizon around it. In millimetres. */
const MIDDLE: Spot = [158, 125]
const PLACE: Spot = [98, 84]
const HORIZON = 117
/** The moment whose shadows are drawn: in the afternoon, when they are about as long as the building is high. */
const SHADOWS = { day: 'summer', hour: 15.5 } as const
/** Light of drawings: from the top left, at 45 degrees. */
const DRAWN: Place = [-0.5, 0.5, Math.SQRT1_2]
/** A side with less of the glass than this does not open the building, and only the first ones are named. */
const OPEN = { share: 0.12, named: 2 }

/** The building in its place: north, the course of the sun, the ways in, what it opens to, and its neighbours when they are known. */
export function siteSketch(subject: Subject): Sketch {
  const { outer, hand, north, sun, neighbours, project, storeys, sides, land } = subject
  const pad = createPad(hand)
  const box = boxOf(outer)
  const centre: Point = [Math.round(box.minX + box.maxX) / 2, Math.round(box.minY + box.maxY) / 2]
  const scale = scaleFor([box.maxX - box.minX, box.maxY - box.minY], PLACE)
  const onPaper = ([x, y]: Point): Spot => [MIDDLE[0] + (x - centre[0]) * scale, MIDDLE[1] + (y - centre[1]) * scale]
  pad.from(onPaper([0, 0]))

  const moment = sun?.at(SHADOWS.day, SHADOWS.hour)
  const light = moment && moment.altitude > 12 ? moment.towards : DRAWN
  const reach = (HORIZON * 1.1) / scale
  const scene = sceneOf([...outer, ...neighbours.flatMap((one, i) => standing(one, i, land))], land.within(ringAround({ minX: centre[0], maxX: centre[0], minY: centre[1], maxY: centre[1] }, reach)))
  const view = scene.seen(fromAbove)
  const fall = (Math.atan2(-light[1], -light[0]) * 180) / Math.PI
  drawView(pad, scene, view, { onPaper, sun: light, flat: fall + 90, strength: 0.8 })
  for (const { from, to, weight } of railsOf(subject)) {
    if (weight === 'edge') for (const [a, b] of view.visible(from, to)) pad.line(onPaper(a), onPaper(b), 'thin')
  }
  for (const { footprint, height } of neighbours) {
    if (height === null) for (const { outer } of footprint) pad.path(outer.map(onPaper), 'fold', { isClosed: true })
  }

  const plot = project.settings.ground?.outline
  if (plot) drawPlot(pad, subject, { middle: MIDDLE, radius: HORIZON - 2 }, onPaper)

  const facts: Fact[] = []
  if (sun && north !== null) facts.push(...sunPath(pad, sun))
  if (north !== null) northArrow(pad, [FIELD.width - 30, FIELD.height - 34], north, 9)
  scaleBar(pad, [14, 12], scale)

  for (const { opening, at, out, room } of entrancesOf(subject)) {
    const end = onPaper([at[0], at[1]])
    const [from, to] = [beside(end, out, 27), beside(end, out, 7)]
    bigArrow(pad, from, to, 6)
    facts.push({ id: `access.${opening.id}`, text: `Accès · ${roomName(project, room) ?? 'porte'}`, on: { element: opening.id }, spot: beside(end, out, 24) })
  }
  const glass = sides.reduce((total, { glazed }) => total + glazed, 0)
  const open = sides.filter(({ glazed }) => glazed > 0 && glazed >= glass * OPEN.share).sort((a, b) => b.glazed - a.glazed)
  const print = footprintsOf(subject).whole
  for (const [i, side] of open.entries()) {
    const spot = opens(pad, subject, side, print, scale, onPaper)
    if (!spot || i >= OPEN.named) continue
    const name = north === null ? null : compassName(side.out, north)
    facts.push({
      id: `opening.${Math.round(side.out[0] * 10)}.${Math.round(side.out[1] * 10)}`.replaceAll('-', 'm'), on: {}, spot,
      text: `${name ? `Ouvert ${towards(name)}` : 'Ouvert de ce côté'} : ${Math.round(side.glazed)} m² de verre`,
    })
  }
  if (storeys.length > 0 && print.length > 0) facts.push({ id: 'footprint', text: `Emprise ${Math.round(print.reduce((total, one) => total + area(one), 0))} m²`, on: {}, spot: null })
  if (land.terrain && print.length > 0) facts.push({ id: 'ground', text: groundText(print.flatMap(({ outer }) => outer).map(land.heightAt)), on: {}, spot: null })
  if (moment && light !== DRAWN) facts.push({ id: 'light', text: `Ombres du ${DAYS[SHADOWS.day].name}, ${duration(SHADOWS.hour)} au soleil`, on: {}, spot: null })

  return {
    pad, facts, targets: targetsOf(subject, view, onPaper).filter(({ spot: [x, y] }) => Math.hypot(x - MIDDLE[0], y - MIDDLE[1]) < HORIZON),
    spotOf: (on) => {
      const place = placeOf(subject, on)
      return place && onPaper([place[0], place[1]])
    },
    missing: [
      ...(north === null ? ['Direction du nord inconnue : ni nord, ni course du soleil.'] : sun ? [] : ['Lieu du projet inconnu : pas de course du soleil.']),
      ...(neighbours.length === 0 ? [plot ? 'Voisins non donnés.' : 'Voisins et limites du terrain non donnés.'] : plot ? [] : ['Limites du terrain non données.']),
      ...land.notes,
    ],
  }
}

const beside = ([x, y]: Spot, [dx, dy]: Point, by: number): Spot => [x + dx * by, y + dy * by]

/** The dome of the sky seen from above: where the sun rises, how high it stands at noon, where it sets. */
function sunPath(pad: Pad, sun: Sun): Fact[] {
  const on = ({ towards: [x, y] }: { towards: Place }): Spot => [MIDDLE[0] + x * HORIZON, MIDDLE[1] + y * HORIZON]
  const facts: Fact[] = []
  const ring = Array.from({ length: 48 }, (_, i): Spot => [MIDDLE[0] + HORIZON * Math.cos((i * Math.PI) / 24), MIDDLE[1] + HORIZON * Math.sin((i * Math.PI) / 24)])
  pad.path(ring, 'ghost', { isCurved: true, isClosed: true })
  for (const day of ['summer', 'winter'] as const) {
    const course = sun.course(day)
    if (course.length < 12) continue
    const rough = course.filter((_, i) => i % 9 === 0 || i === course.length - 1)
    pad.path(rough.map(on), 'edge', { isCurved: true, colour: 'idea' })
    for (const hour of [6, 9, 15, 18]) {
      const at = sun.at(day, hour)
      if (at.altitude < 1) continue
      const [x, y] = on(at)
      pad.line([x - 1.2, y - 1.2], [x + 1.2, y + 1.2], 'fold', { colour: 'idea', isLoose: false })
      label(pad, `${hour} h`, [x, y], 5)
    }
    const noon = sun.at(day, 12)
    sunMark(pad, on(noon), 2.6)
    facts.push({ id: `sun.${day}`, text: sunText(day, course.length / 12, noon.altitude), on: {}, spot: on(noon) })
    for (const end of [course[0]!, course.at(-1)!]) {
      const [x, y] = on(end)
      pad.path([[x + 1.2, y], [x, y + 1.2], [x - 1.2, y], [x, y - 1.2]], 'fold', { isClosed: true, colour: 'idea' })
    }
  }
  return facts
}

const sunText = (day: Day, hours: number, high: number) => `${DAYS[day].name} : ${duration(hours)} de jour, midi à ${Math.round(high)}°`

const towards = (name: string) => (/^[eo]/.test(name) ? `à l'${name}` : `au ${name}`)

/** Small words outside the circle that they belong to. */
function label(pad: Pad, text: string, [x, y]: Spot, by: number) {
  const [dx, dy] = [x - MIDDLE[0], y - MIDDLE[1]]
  const far = Math.hypot(dx, dy) || 1
  const size = 2.2
  const [cx, cy] = [x + (dx / far) * by, y + (dy / far) * by]
  const [wide, high] = [writtenWidth(text, size) / 2 + 0.7, size / 2 + 0.7]
  // The circle of the horizon stops on each side of the hour.
  pad.paper([[[cx - wide, cy - high], [cx + wide, cy - high], [cx + wide, cy + high], [cx - wide, cy + high]]])
  write(pad, [text], [cx, cy - size / 2], { size, align: 'centre', colour: 'idea' })
}

/** Arrows of a way in and of an opening keep this far from each other, in millimetres. */
const APART = 26

/** Three light arrows that open from the glass of one side. Gives the place where they can be named. */
function opens(pad: Pad, subject: Subject, { out }: Side, print: readonly Polygon[], scale: number, onPaper: (point: Point) => Spot): Spot | null {
  const own = subject.bays.filter((bay) => bay.isGlazed && bay.out[0] * out[0] + bay.out[1] * out[1] > 0.99).sort((a, b) => b.area - a.area)
  // Along the wall only: a storey that is set back opens above the door all the same.
  const place = ([x, y]: readonly number[]) => (x! * -out[1] + y! * out[0]) * scale
  const doors = entrancesOf(subject).map(({ at }) => place(at))
  const far = ({ at }: Bay) => Math.min(Infinity, ...doors.map((door) => Math.abs(door - place(at))))
  const bay = own.find((one) => far(one) > APART) ?? own[0]
  if (!bay) return null
  const [x, y] = bay.at
  // The arrows start outside, even for a storey that is set back.
  const past = Math.max(0, ...print.flatMap(({ outer }) => outer.map(([px, py]) => (px - x) * out[0] + (py - y) * out[1])))
  const middle = onPaper([x + out[0] * past, y + out[1] * past])
  const turned = (degrees: number): Point => {
    const turn = (degrees * Math.PI) / 180
    return [out[0] * Math.cos(turn) - out[1] * Math.sin(turn), out[0] * Math.sin(turn) + out[1] * Math.cos(turn)]
  }
  const aside: Point = [-out[1], out[0]]
  for (const [degrees, shift] of [[-24, -5], [0, 0], [24, 5]] as const) {
    const start = beside(middle, aside, shift)
    arrow(pad, [beside(start, turned(degrees), 9), beside(start, turned(degrees), 25)], { weight: 'fold', head: 2.6 })
  }
  return beside(middle, out, 27)
}

/** A neighbour as an upright volume. Its roof is not known. */
function standing({ footprint, height }: Neighbour, i: number, land: Land) {
  if (height === null) return []
  return footprint.flatMap(({ outer }: Polygon, k) => {
    const low = Math.min(...outer.map(land.heightAt), height) - 1
    return prism({ outer, holes: [] }, low, height, `neighbour-${i}-${k}`)
  })
}
