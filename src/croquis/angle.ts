import { metres } from '../core/french'
import type { Point } from '../core/types'
import type { Spot } from '../draw/types'
import { cutBy } from './cut'
import { fromAfar, fromPlace, type Eye, type Place } from './eye'
import { person } from './figures'
import { bestOutlook, lightFor, momentName } from './outlook'
import type { Land } from './land'
import { createPad } from './pad'
import { panesOf } from './panes'
import { placeOf, targetsOf } from './places'
import { railsOf } from './rails'
import { drawView } from './render'
import { sceneOf } from './scene'
import { FIELD, scaleFor, type Fact, type Sketch } from './sketch'
import { entrancesOf, roomName, type Subject } from './subject'
import { compassName } from './sunlight'

/** The height of the eyes of someone who walks, and how much one looks down from above. */
const EYES = 1.6
const DOWN = 34
/** How far one stands, compared with the size of the building, and never nearer than this, in metres. */
const AWAY = { times: 1.75, least: 14 }
/** The ground is drawn from this far in front of the eyes, in metres. */
const IN_FRONT = 1
/** The place of the building on the paper, in millimetres. */
const PLACE: Spot = [266, 170]
const GROUND = 54
/** Lines that go past the building towards the distance. */
const BEYOND = { from: 45, by: 26 }

/** The view that gives the idea: two sides of the building, at the height of the eyes. */
export function angleSketch(subject: Subject): Sketch {
  const { choices, outer, top, hand, north, project, land } = subject
  const pad = createPad(hand)
  const towards = choices.towards ?? bestOutlook(subject)
  const light = lightFor(subject, towards)
  const box = boxOf(outer)
  const isAbove = choices.eye === 'above'
  const { from, distance } = walkerAt(box, towards, land)
  const eye = isAbove ? fromAfar(towards, DOWN) : fromPlace(from, towards, distance)
  const shadow = Math.min(30, (box.high / Math.tan(Math.asin(light.towards[2]))) + 3)
  const ground = ringAround(box, shadow)
  const scene = sceneOf(outer, land.within(isAbove ? ground : cutBy(ground, ([x, y]) => (x - from[0]) * eye.ahead[0] + (y - from[1]) * eye.ahead[1] - IN_FRONT)))
  const view = scene.seen(eye)

  const seen = view.lines.flatMap(({ points }) => points)
  const [minU, maxU, minV, maxV] = [Math.min(...seen.map(([u]) => u)), Math.max(...seen.map(([u]) => u)), Math.min(...seen.map(([, v]) => v)), Math.max(...seen.map(([, v]) => v))]
  const scale = scaleFor([maxU - minU, maxV - minV], PLACE)
  const middle = Math.round((minU + maxU) * 2) / 4
  const foot = Math.round(minV * 2) / 2
  const onPaper = ([u, v]: Point): Spot => [FIELD.width / 2 + (u - middle) * scale, GROUND + (v - foot) * scale]
  const spotAt = (place: Place): Spot | null => {
    const at = eye.see(place)
    return at && onPaper([at[0], at[1]])
  }
  pad.from(onPaper([0, 0]))

  if (!isAbove) horizon(pad, onPaper([0, from[2]])[1], onPaper([minU, 0])[0], onPaper([maxU, 0])[0])
  drawView(pad, scene, view, { onPaper, sun: light.towards, flat: isAbove ? flatAngle(eye, light.towards) : 2 })
  for (const { from, to, weight } of railsOf(subject)) {
    for (const [a, b] of view.visible(from, to)) pad.line(onPaper(a), onPaper(b), weight, { isLoose: weight === 'edge' })
  }
  for (const { from, to } of panesOf(subject)) for (const [a, b] of view.visible(from, to)) pad.line(onPaper(a), onPaper(b), 'thin', { isLoose: false })
  if (eye.isPerspective) {
    for (const { points, weight } of view.lines) {
      if (weight === 'profile' && points.length === 2) beyond(pad, onPaper(points[0]!), onPaper(points[1]!))
    }
  }

  const entrances = entrancesOf(subject).filter(({ out }) => out[0] * eye.ahead[0] + out[1] * eye.ahead[1] < -0.1)
<<<<<<< ours
  if (!choices.hides?.includes('people')) {
    for (const [place, way] of walkers(entrances[0]?.at, entrances[0]?.out, box, eye, land)) {
      const [feet, head] = [spotAt(place), spotAt([place[0], place[1], place[2] + 1.7])]
      if (feet && head && Math.abs(feet[0] - FIELD.width / 2) < FIELD.width / 2 - 8 && view.visible([place[0], place[1], place[2] + 0.2], [place[0], place[1], place[2] + 1.6]).length > 0) person(pad, feet, (head[1] - feet[1]) / 1.7, way)
=======
  if (choices.people) {
    for (const [place, way] of walkers(entrances[0]?.at, entrances[0]?.out, box, eye)) {
      const [feet, head] = [spotAt(place), spotAt([place[0], place[1], 1.7])]
      if (feet && head && Math.abs(feet[0] - FIELD.width / 2) < FIELD.width / 2 - 8 && view.visible([place[0], place[1], 0.2], [place[0], place[1], 1.6]).length > 0) person(pad, feet, (head[1] - feet[1]) / 1.7, way)
>>>>>>> theirs
    }
  }

  const facts: Fact[] = [
    ...entrances.slice(0, 2).map(({ opening, at, low, room }): Fact => ({
      id: `access.${opening.id}`, text: roomName(project, room) ?? 'Accès', on: { element: opening.id }, spot: spotAt([at[0], at[1], (low + at[2]) / 2]),
    })),
    ...(top === null ? [] : [{ id: 'height', text: `Hauteur ${metres(top)}`, on: {}, spot: highest(view.lines, onPaper) }]),
    ...(north === null ? [] : [{ id: 'sight', text: `Vu du ${compassName([-eye.ahead[0], -eye.ahead[1]], north)}`, on: {}, spot: null }]),
    { id: 'light', text: momentName(light), on: {}, spot: null },
  ]
  return {
    towards, pad, facts, targets: targetsOf(subject, view, onPaper),
    spotOf: (on) => {
      const place = placeOf(subject, on)
      return place && spotAt(place)
    },
    missing: [
      ...(top === null ? ['Hauteur du bâtiment non écrite : il manque un niveau.'] : []),
      ...(light.when ? [] : ['Ombres sans date : donnez le nord et le lieu du projet.']),
      ...land.notes,
    ],
  }
}

interface Around { minX: number; minY: number; maxX: number; maxY: number; low: number; high: number }

/** The ground around a building, as far as its shadow can go, anticlockwise. */
export const ringAround = ({ minX, minY, maxX, maxY }: Omit<Around, 'low' | 'high'>, by: number): Point[] =>
  [[minX - by, minY - by], [maxX + by, minY - by], [maxX + by, maxY + by], [minX - by, maxY + by]]

export function boxOf(volumes: Subject['volumes']): Around {
  const box: Around = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity, low: 0, high: 0 }
  for (const { positions } of volumes) {
    for (let i = 0; i < positions.length; i += 3) {
      box.minX = Math.min(box.minX, positions[i]!)
      box.maxX = Math.max(box.maxX, positions[i]!)
      box.minY = Math.min(box.minY, positions[i + 1]!)
      box.maxY = Math.max(box.maxY, positions[i + 1]!)
      box.low = Math.min(box.low, positions[i + 2]!)
      box.high = Math.max(box.high, positions[i + 2]!)
    }
  }
  return box
}

/** Someone stands far enough to see the whole building. The place moves by whole metres, so that a small change leaves the rest of the drawing alone. */
function walkerAt({ minX, minY, maxX, maxY, high }: Around, towards: number, land: Land): { from: Place; distance: number } {
  const [x, y] = [Math.round(minX + maxX) / 2, Math.round(minY + maxY) / 2]
  const distance = Math.max(AWAY.least, Math.round(AWAY.times * Math.max(Math.hypot(maxX - minX, maxY - minY), high)))
  const turn = (towards * Math.PI) / 180
  const at: Point = [x - distance * Math.cos(turn), y - distance * Math.sin(turn)]
  return { from: [...at, land.heightAt(at) + EYES], distance }
}

/** A few strokes of ground in front of the building: below its foot, from and to, in millimetres. */
const FRONT = [[6.5, 152, 246], [10, 176, 226], [11.5, 84, 158]] as const

/** The horizon stops before the building: one line on each side, and a few strokes of ground in front. */
function horizon(pad: ReturnType<typeof createPad>, y: number, left: number, right: number) {
  pad.line([8, y], [Math.max(14, left - 6), y], 'thin')
  pad.line([right + 6, y], [Math.max(FIELD.width - 8, right + 14), y], 'thin')
  for (const [below, from, to] of FRONT) pad.line([from, GROUND - below], [to, GROUND - below], 'ghost')
}

function beyond(pad: ReturnType<typeof createPad>, a: Spot, b: Spot) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1])
  if (length < BEYOND.from || Math.abs(b[0] - a[0]) < length * 0.3) return
  const past = (from: Spot, to: Spot): Spot => [to[0] + ((to[0] - from[0]) / length) * BEYOND.by, to[1] + ((to[1] - from[1]) / length) * BEYOND.by]
  pad.line(a, past(b, a), 'ghost')
  pad.line(b, past(a, b), 'ghost')
}

/** Two people on their way to the door, and someone further away. */
function walkers(door: Place | undefined, out: Point | undefined, { minX, minY, maxX, maxY }: Around, eye: Eye, land: Land): [Place, 1 | -1][] {
  const [ax, ay] = eye.ahead
  const on = (x: number, y: number): Place => [x, y, land.heightAt([x, y])]
  const along = (place: readonly number[], away: number, aside: number): Place => on(place[0]! + ax * away + ay * aside, place[1]! + ay * away - ax * aside)
  const near: [Place, 1 | -1][] = door && out
    ? [[on(door[0] + out[0] * 3.4 - out[1] * 1.3, door[1] + out[1] * 3.4 + out[0] * 1.3), 1], [on(door[0] + out[0] * 4.3 - out[1] * 1.9, door[1] + out[1] * 4.3 + out[0] * 1.9), -1]]
    : []
  const middle = [(minX + maxX) / 2, (minY + maxY) / 2]
  const size = Math.hypot(maxX - minX, maxY - minY) / 2
  return [...near, [along(middle, -size * 0.5, size * 1.15), -1]]
}

/** The direction that the shadow of a pole has on the paper. */
export function flatAngle(eye: Eye, sun: Place): number {
  const [from, to] = [eye.see([0, 0, 0])!, eye.see([-sun[0], -sun[1], 0])!]
  return (Math.atan2(to[1] - from[1], to[0] - from[0]) * 180) / Math.PI
}

function highest(lines: readonly { points: Point[] }[], onPaper: (point: Point) => Spot): Spot {
  return onPaper(lines.flatMap(({ points }) => points).reduce((best, point) => (point[1] > best[1] ? point : best)))
}
